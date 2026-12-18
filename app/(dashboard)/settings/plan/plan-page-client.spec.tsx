// @vitest-environment jsdom
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseHistoryList.action', () => ({tenantPlanPurchaseHistoryListAction: vi.fn()}));
const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({refresh})}));
const permissions = {current: ['purchase_plan']};
vi.mock('@/components/dashboard/dashboard-profile-context', () => ({
    useDashboardProfile: () => ({hasPermission: (key: string) => permissions.current.includes(key)}),
}));
vi.mock('./components/PlanPurchaseCancelDialog', () => ({
    PlanPurchaseCancelDialog: ({purchase, onSuccess}: {purchase: {id: string}; onSuccess: () => void}) => (
        <div data-testid="cancel-dialog" data-purchase={purchase.id}>
            <button onClick={onSuccess}>cancel-success</button>
        </div>
    ),
}));
vi.mock('./components/PlanPurchaseSlipDialog', () => ({
    PlanPurchaseSlipDialog: ({planName, signedUrl}: {planName: string; signedUrl: string}) => (
        <div data-testid="slip-dialog" data-plan={planName} data-url={signedUrl}/>
    ),
}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseSlipRead.action', () => ({tenantPlanPurchaseSlipReadAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), dismiss: vi.fn()})}));
vi.mock('./components/PurchasePlanDialog', () => ({
    PurchasePlanDialog: ({plan, quote, estimatedPeriodEnd}: {plan: {id: string}; quote?: {kind: string}; estimatedPeriodEnd: Date | null}) => (
        <div data-testid="purchase-dialog" data-plan={plan.id} data-kind={quote?.kind ?? 'unknown'}
             data-end={estimatedPeriodEnd ? estimatedPeriodEnd.toISOString() : 'none'}/>
    ),
}));

import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {toast} from 'sonner';
import {tenantPlanPurchaseSlipReadAction} from '@/server/tenant/infrastructure/actions/tenantPlanPurchaseSlipRead.action';
import {PlanPageClient, PlanPageClientProps} from './plan-page-client';

// โควตาบนการ์ดแผนแสดงผ่าน t(...) — ต้อง init i18next ก่อน (pattern เดียวกับ RoomBatchCreateForm.spec.tsx)
beforeAll(async () => {
    if (!i18next.isInitialized) {
        await i18next.init(getOptions());
    }
});

const plans = [
    {id: 'Basic', name: 'Basic', price: 100, billingPeriodDays: 30, limits: {rooms: 10, workspaces: 1, users: 3}},
    {id: 'Starter', name: 'Starter', price: 200, billingPeriodDays: 30, limits: {rooms: 20, workspaces: 1, users: 3}},
];
const summary = {
    planId: 'Basic', planName: 'Basic', status: 'ACTIVE', effectiveStatus: 'ACTIVE',
    trialEndsAt: null, currentPeriodEnd: new Date('2026-10-24T00:00:00.000Z'),
};

const allowed = (kind: 'NEW' | 'RENEWAL' | 'UPGRADE', extra: Record<string, unknown> = {}) =>
    ({allowed: true, kind, amountDue: 100, creditAmount: 0, remainingDays: 0, newPeriodDays: 30, ...extra});

// quote ต่อแผน (server คำนวณมาให้) — ค่า default: Basic (แผนปัจจุบัน, currentPeriodEnd อนาคต) = RENEWAL, แผนอื่น = NEW
// สมจริงตามที่ evaluatePlanChange จะตอบจริงๆ; ส่ง override เฉพาะแผนที่เทสต์สนใจ, ส่ง undefined = quote โหลดไม่สำเร็จ
const quotesWith = (byPlanId: Record<string, unknown> = {}) => {
    const result: Record<string, unknown> = {Basic: allowed('RENEWAL'), Starter: allowed('NEW')};
    for (const [planId, quote] of Object.entries(byPlanId)) {
        if (quote === undefined) delete result[planId];
        else result[planId] = quote;
    }
    return result as PlanPageClientProps['quotes'];
};

const renderPage = (props: Partial<PlanPageClientProps> = {}) => render(
    <PlanPageClient
        summary={summary as PlanPageClientProps['summary']}
        plans={plans}
        latestPurchase={null}
        quotes={quotesWith()}
        initialHistory={null}
        estimatedPeriodEnds={{}}
        {...props}
    />,
);

// ปุ่มซื้อ/ต่ออายุ/อัปเกรดบนการ์ดแผน — ไม่รวมปุ่ม "ยกเลิกรายการ" ของ owner บน notice ซึ่งต้องกดได้ตอน PENDING
const buyButtons = () => screen.getAllByRole('button').filter((button) => button.textContent !== 'ยกเลิกรายการ');

const historyItem = (overrides: Record<string, unknown> = {}) => ({
    id: 'p-1', orderNo: 'PO000001', expiresAt: null, planName: 'Starter', fromPlanName: null, kind: 'NEW', amount: 200, creditAmount: 0, billingPeriodDays: 30,
    status: 'PENDING', rejectReason: null, createdAt: new Date('2026-09-24T00:00:00.000Z'), reviewedAt: null, canceledAt: null,
    ...overrides,
}) as PlanPageClientProps['latestPurchase'] & never;

describe('PlanPageClient purchase review state', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissions.current = ['purchase_plan'];
    });
    afterEach(cleanup);

    it('Rule B: while a purchase is PENDING every buy button is disabled and the waiting notice is shown', () => {
        renderPage({
            latestPurchase: {id: 'p-1', orderNo: 'PO000001', expiresAt: null, status: 'PENDING', planName: 'Starter', rejectReason: null, createdAt: new Date()},
        });

        expect(screen.getByTestId('plan-purchase-notice')).toHaveAttribute('data-status', 'PENDING');
        const buttons = buyButtons();
        expect(buttons.length).toBeGreaterThan(0);
        for (const button of buttons) expect(button).toBeDisabled();
    });

    it('after a REJECTED purchase the owner sees the reason and can buy again', () => {
        renderPage({
            latestPurchase: {id: 'p-1', orderNo: 'PO000001', expiresAt: null, status: 'REJECTED', planName: 'Starter', rejectReason: 'ยอดไม่ตรง', createdAt: new Date()},
        });

        expect(screen.getByTestId('plan-purchase-notice')).toHaveTextContent('ยอดไม่ตรง');
        expect(screen.getByRole('button', {name: 'ซื้อแผนนี้'})).toBeEnabled();
    });

    it('with no purchase history there is no notice and the other plan can be bought', () => {
        renderPage();

        expect(screen.getByRole('button', {name: 'ซื้อแผนนี้'})).toBeEnabled();
        expect(screen.queryByTestId('plan-purchase-notice')).not.toBeInTheDocument();
    });

    it('Rule U: shows "ต่ออายุแผนนี้" (enabled) for the current plan when the quote says renewal is allowed', () => {
        renderPage({quotes: quotesWith({Basic: allowed('RENEWAL')})});

        expect(screen.getByRole('button', {name: 'ต่ออายุแผนนี้'})).toBeEnabled();
        // ป้าย "แผนปัจจุบัน" ยังอยู่ทั้งที่การ์ดสรุปด้านบนและบนการ์ดแผน (2 จุด)
        expect(screen.getAllByText('แผนปัจจุบัน')).toHaveLength(2);
    });

    it('Rule U: disables the current plan\'s button and shows the opens-at date when the quote says renewal is too early', () => {
        const opensAt = new Date('2026-10-13T00:00:00.000Z');
        renderPage({quotes: quotesWith({Basic: {allowed: false, reason: 'RENEWAL_TOO_EARLY', opensAt}})});

        const button = screen.getByRole('button', {name: 'ต่ออายุแผนนี้'});
        expect(button).toBeDisabled();
        expect(screen.getByTestId('plan-blocked-Basic')).toHaveTextContent('13');
    });

    it('Rule V: shows "อัปเกรดแผนนี้" (enabled) for another plan when the quote says it is an upgrade', () => {
        renderPage({quotes: quotesWith({Starter: allowed('UPGRADE', {amountDue: 167, creditAmount: 33})})});

        expect(screen.getByRole('button', {name: 'อัปเกรดแผนนี้'})).toBeEnabled();
    });

    it('Rule W: disables a plan and explains why when the quote blocks a downgrade', () => {
        renderPage({quotes: quotesWith({Starter: {allowed: false, reason: 'DOWNGRADE_NOT_ALLOWED'}})});

        const button = screen.getByRole('button', {name: 'ซื้อแผนนี้'});
        expect(button).toBeDisabled();
        expect(screen.getByTestId('plan-blocked-Starter')).toHaveTextContent('หลังจากรอบปัจจุบันสิ้นสุด');
    });

    // BR-37 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-37: disables a plan the tenant has outgrown and says what to reduce, with current/limit per quota', () => {
        renderPage({quotes: quotesWith({Starter: {allowed: false, reason: 'OVER_QUOTA', overages: [
            {feature: 'rooms', current: 18, limit: 10}, {feature: 'users', current: 4, limit: 3},
        ]}})});

        expect(screen.getByRole('button', {name: 'ซื้อแผนนี้'})).toBeDisabled();
        const reason = screen.getByTestId('plan-blocked-Starter');
        expect(reason).toHaveTextContent('ใช้งานเกินโควตาของแผนนี้');
        expect(reason).toHaveTextContent('ห้อง 18/10');
        expect(reason).toHaveTextContent('ผู้ใช้ 4/3');
        expect(reason).toHaveTextContent('ลดให้อยู่ในโควตาก่อน');
    });

    it('opens the purchase dialog carrying the exact quote of the clicked plan', () => {
        const quotes = quotesWith({Basic: allowed('RENEWAL'), Starter: allowed('UPGRADE', {amountDue: 167, creditAmount: 33})});
        renderPage({quotes});

        fireEvent.click(screen.getByRole('button', {name: 'ต่ออายุแผนนี้'}));
        expect(screen.getByTestId('purchase-dialog')).toHaveAttribute('data-plan', 'Basic');
        expect(screen.getByTestId('purchase-dialog')).toHaveAttribute('data-kind', 'RENEWAL');

        cleanup();
        renderPage({quotes});
        fireEvent.click(screen.getByRole('button', {name: 'อัปเกรดแผนนี้'}));
        expect(screen.getByTestId('purchase-dialog')).toHaveAttribute('data-plan', 'Starter');
        expect(screen.getByTestId('purchase-dialog')).toHaveAttribute('data-kind', 'UPGRADE');
    });

    it('falls back to an enabled generic buy button when a plan\'s quote could not be loaded (fail-open, server still enforces)', () => {
        renderPage({quotes: quotesWith({Starter: undefined})});

        expect(screen.getByRole('button', {name: 'ซื้อแผนนี้'})).toBeEnabled();
    });

    it('Rule B still wins: a pending purchase disables the renew button too', () => {
        renderPage({
            quotes: quotesWith({Basic: allowed('RENEWAL')}),
            latestPurchase: {id: 'p-1', orderNo: 'PO000001', expiresAt: null, status: 'PENDING', planName: 'Basic', rejectReason: null, createdAt: new Date()},
        });

        expect(screen.getByTestId('plan-purchase-notice')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'ต่ออายุแผนนี้'})).not.toBeInTheDocument();
        for (const button of buyButtons()) expect(button).toBeDisabled();
    });

    // APP-18 — docs/feature/launch/phase1-sales-launch.md § 3
    it('APP-18: passes the estimated period end of the chosen plan to the confirm dialog', () => {
        const end = new Date('2026-11-20T00:00:00.000Z');
        renderPage({estimatedPeriodEnds: {Starter: end}});

        fireEvent.click(screen.getByRole('button', {name: 'ซื้อแผนนี้'}));
        expect(screen.getByTestId('purchase-dialog')).toHaveAttribute('data-end', end.toISOString());
    });

    it('APP-18 Rule E: while an order is AWAITING_PAYMENT every buy button is disabled and the notice links to the order', () => {
        renderPage({
            latestPurchase: {
                id: 'p-1', orderNo: 'PO000123', expiresAt: new Date(Date.now() + 86_400_000), status: 'AWAITING_PAYMENT',
                planName: 'Starter', rejectReason: null, createdAt: new Date(),
            },
        });

        expect(screen.getByTestId('plan-purchase-notice')).toHaveAttribute('data-status', 'AWAITING_PAYMENT');
        expect(screen.getByRole('link', {name: 'ไปที่ใบสั่งซื้อ'})).toHaveAttribute('href', '/settings/plan/orders/p-1');
        for (const button of buyButtons()) expect(button).toBeDisabled();
    });

    it('APP-18 Rule J: an expired AWAITING_PAYMENT order no longer blocks buying', () => {
        renderPage({
            latestPurchase: {
                id: 'p-1', orderNo: 'PO000123', expiresAt: new Date(Date.now() - 1000), status: 'AWAITING_PAYMENT',
                planName: 'Starter', rejectReason: null, createdAt: new Date(),
            },
        });

        expect(screen.queryByTestId('plan-purchase-notice')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'ซื้อแผนนี้'})).toBeEnabled();
    });
});

describe('PlanPageClient history & cancel', () => {
    const pending = {id: 'p-1', orderNo: 'PO000001', expiresAt: null, status: 'PENDING' as const, planName: 'Starter', rejectReason: null, createdAt: new Date()};

    beforeEach(() => {
        vi.clearAllMocks();
        permissions.current = ['purchase_plan'];
    });
    afterEach(cleanup);

    it('Rule H: shows the purchase history when the server returned it (owner)', () => {
        renderPage({initialHistory: {items: [historyItem()], total: 1}});
        expect(screen.getByText('ประวัติการซื้อแผน')).toBeInTheDocument();
    });

    it('Rule H: hides the history section when the server returned none (no purchase_plan)', () => {
        renderPage({initialHistory: null});
        expect(screen.queryByText('ประวัติการซื้อแผน')).not.toBeInTheDocument();
    });

    it('Rule H: hides the cancel button on the pending notice without purchase_plan', () => {
        permissions.current = [];
        renderPage({latestPurchase: pending});
        expect(screen.queryByRole('button', {name: 'ยกเลิกรายการ'})).not.toBeInTheDocument();
    });

    it('BR-25: the review notice offers no cancel once a slip is attached', () => {
        renderPage({latestPurchase: pending});
        expect(screen.queryByRole('button', {name: 'ยกเลิกรายการ'})).not.toBeInTheDocument();
    });

    it('cancels an unpaid order from the history and refreshes the server data', () => {
        renderPage({initialHistory: {items: [historyItem({status: 'AWAITING_PAYMENT'})], total: 1}});

        fireEvent.click(screen.getAllByRole('button', {name: 'ยกเลิก'})[0]);
        expect(screen.getByTestId('cancel-dialog')).toHaveAttribute('data-purchase', 'p-1');
        fireEvent.click(screen.getByRole('button', {name: 'cancel-success'}));
        expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('Rule D: after canceling the pending purchase the buy buttons are enabled again', () => {
        const {rerender} = renderPage({latestPurchase: pending});
        for (const button of buyButtons()) expect(button).toBeDisabled();

        rerender(<PlanPageClient summary={summary as PlanPageClientProps['summary']} plans={plans}
                                 latestPurchase={{...pending, status: 'CANCELED'}} quotes={quotesWith()} initialHistory={null} estimatedPeriodEnds={{}}/>);

        expect(screen.queryByTestId('plan-purchase-notice')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'ซื้อแผนนี้'})).toBeEnabled();
    });

    it('signs the slip once when view slip is clicked, then opens it', async () => {
        vi.mocked(tenantPlanPurchaseSlipReadAction).mockResolvedValueOnce({signedUrl: 'https://signed/a.png'});
        renderPage({initialHistory: {items: [historyItem({status: 'APPROVED'})], total: 1}});

        fireEvent.click(screen.getAllByRole('button', {name: 'ดูสลิป'})[0]);

        const dialog = await screen.findByTestId('slip-dialog');
        expect(dialog).toHaveAttribute('data-url', 'https://signed/a.png');
        expect(dialog).toHaveAttribute('data-plan', 'Starter');
        expect(tenantPlanPurchaseSlipReadAction).toHaveBeenCalledTimes(1);
        expect(tenantPlanPurchaseSlipReadAction).toHaveBeenCalledWith({purchaseId: 'p-1'});
    });

    it('ignores repeated clicks while the slip is being signed', async () => {
        let resolve!: (value: { signedUrl: string }) => void;
        vi.mocked(tenantPlanPurchaseSlipReadAction).mockReturnValueOnce(new Promise((r) => { resolve = r; }));
        renderPage({initialHistory: {items: [historyItem({status: 'APPROVED'})], total: 1}});

        const button = screen.getAllByRole('button', {name: 'ดูสลิป'})[0];
        fireEvent.click(button);
        fireEvent.click(button);
        resolve({signedUrl: 'https://signed/a.png'});

        await screen.findByTestId('slip-dialog');
        expect(tenantPlanPurchaseSlipReadAction).toHaveBeenCalledTimes(1);
    });

    it('shows the error and opens no dialog when the slip cannot be signed', async () => {
        vi.mocked(tenantPlanPurchaseSlipReadAction).mockResolvedValueOnce({
            success: false, code: 'error.tenant.planPurchaseSlipUnavailable', statusCode: 502, message: 'ไม่สามารถเปิดสลิปได้',
        });
        renderPage({initialHistory: {items: [historyItem({status: 'APPROVED'})], total: 1}});

        fireEvent.click(screen.getAllByRole('button', {name: 'ดูสลิป'})[0]);

        await waitFor(() => expect(toast.error).toHaveBeenCalled());
        expect(screen.queryByTestId('slip-dialog')).not.toBeInTheDocument();
    });

    it('resets the history to the fresh first page after a router refresh', () => {
        const {rerender} = renderPage({initialHistory: {items: [historyItem()], total: 1}});
        expect(screen.getAllByText('รอตรวจสอบ').length).toBeGreaterThan(0);

        rerender(<PlanPageClient summary={summary as PlanPageClientProps['summary']} plans={plans} latestPurchase={null}
                                 quotes={quotesWith()} initialHistory={{items: [historyItem({status: 'CANCELED', canceledAt: new Date()})], total: 1}} estimatedPeriodEnds={{}}/>);

        expect(screen.queryByText('รอตรวจสอบ')).not.toBeInTheDocument();
        expect(screen.getAllByText('ยกเลิกแล้ว').length).toBeGreaterThan(0);
    });

    // APP-03 — การ์ดแผนบอกโควตาให้ลูกค้าเลือกแผนได้เองโดยไม่ต้องถาม
    it('shows the room, workspace and user limits on each plan card', () => {
        renderPage();

        const basic = screen.getByTestId('plan-limits-Basic');
        expect(basic).toHaveTextContent('ห้องพักสูงสุด 10 ห้อง');
        expect(basic).toHaveTextContent('หอพัก 1 แห่ง');
        expect(basic).toHaveTextContent('ผู้ใช้งาน 3 คน');
        expect(basic).toHaveTextContent('ใช้ได้ทุกฟีเจอร์');
        expect(screen.getByTestId('plan-limits-Starter')).toHaveTextContent('ห้องพักสูงสุด 20 ห้อง');
    });

    it('shows ไม่จำกัด when a plan has no limit for a quota', () => {
        renderPage({plans: [{id: 'Open', name: 'Open', price: 0, billingPeriodDays: 30, limits: {rooms: null, workspaces: 5, users: null}}]});

        const open = screen.getByTestId('plan-limits-Open');
        expect(open).toHaveTextContent('ห้องพักไม่จำกัด');
        expect(open).toHaveTextContent('หอพัก 5 แห่ง');
        expect(open).toHaveTextContent('ผู้ใช้งานไม่จำกัด');
    });

    it('offers a LINE link to ask support before buying when the platform has one', () => {
        renderPage({lineOaUrl: 'https://lin.ee/x'});
        expect(screen.getByRole('link', {name: /LINE/})).toHaveAttribute('href', 'https://lin.ee/x');
    });

    it('shows no LINE link when the platform has not set one', () => {
        renderPage({lineOaUrl: null});
        expect(screen.queryByRole('link', {name: /LINE/})).not.toBeInTheDocument();
    });
});
