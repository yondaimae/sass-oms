// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseHistoryList.action', () => ({tenantPlanPurchaseHistoryListAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), dismiss: vi.fn()})}));

import {tenantPlanPurchaseHistoryListAction} from '@/server/tenant/infrastructure/actions/tenantPlanPurchaseHistoryList.action';
import type {PlanPurchaseHistoryItem} from '@/server/tenant/domain/repositories/tenant.repository';
import {PlanPurchaseHistory} from './PlanPurchaseHistory';

afterEach(cleanup);

const item = (overrides: Partial<PlanPurchaseHistoryItem>): PlanPurchaseHistoryItem => ({
    id: 'p-1', orderNo: 'PO000001', expiresAt: null, planName: 'Basic', fromPlanName: null, kind: 'NEW', amount: 100, creditAmount: 0, billingPeriodDays: 30,
    status: 'APPROVED', rejectReason: null, createdAt: new Date('2026-09-20T00:00:00.000Z'),
    reviewedAt: new Date('2026-09-21T00:00:00.000Z'), canceledAt: null,
    ...overrides,
});

// ตาราง desktop — ใช้ตรวจแถวเดียว (card mobile ซ้ำข้อมูลเดียวกันใน jsdom ที่ไม่มี media query)
const desktopRow = (id: string) => within(screen.getByTestId('plan-history-table')).getByTestId(`plan-history-row-${id}`);

describe('PlanPurchaseHistory', () => {
    const onCancel = vi.fn();
    const onViewSlip = vi.fn();

    beforeEach(() => vi.clearAllMocks());

    it('shows an empty state when the tenant never bought a plan', () => {
        render(<PlanPurchaseHistory initialHistory={{items: [], total: 0}} onCancel={onCancel} onViewSlip={onViewSlip}/>);
        expect(screen.getByText('ยังไม่มีประวัติการซื้อแผน')).toBeInTheDocument();
    });

    it('labels every status including canceled', () => {
        render(<PlanPurchaseHistory
            initialHistory={{
                items: [
                    item({id: 'a', status: 'PENDING', reviewedAt: null}),
                    item({id: 'b', status: 'APPROVED'}),
                    item({id: 'c', status: 'REJECTED', rejectReason: 'ยอดไม่ตรง'}),
                    item({id: 'd', status: 'CANCELED', reviewedAt: null, canceledAt: new Date('2026-09-22T00:00:00.000Z')}),
                ], total: 4,
            }}
            onCancel={onCancel} onViewSlip={onViewSlip}/>);

        expect(desktopRow('a')).toHaveTextContent('รอตรวจสอบ');
        expect(desktopRow('b')).toHaveTextContent('อนุมัติแล้ว');
        expect(desktopRow('c')).toHaveTextContent('ไม่อนุมัติ');
        expect(desktopRow('d')).toHaveTextContent('ยกเลิกแล้ว');
    });

    it('shows the reject reason on a rejected row', () => {
        render(<PlanPurchaseHistory initialHistory={{items: [item({status: 'REJECTED', rejectReason: 'ยอดไม่ตรง'})], total: 1}}
                                    onCancel={onCancel} onViewSlip={onViewSlip}/>);
        expect(desktopRow('p-1')).toHaveTextContent('ยอดไม่ตรง');
    });

    it('shows the previous plan and the discount on an upgrade row', () => {
        render(<PlanPurchaseHistory
            initialHistory={{items: [item({kind: 'UPGRADE', planName: 'Starter', fromPlanName: 'Basic', amount: 167, creditAmount: 33})], total: 1}}
            onCancel={onCancel} onViewSlip={onViewSlip}/>);

        const row = desktopRow('p-1');
        expect(row).toHaveTextContent('อัปเกรด');
        expect(row).toHaveTextContent('Basic');
        expect(row).toHaveTextContent('Starter');
        expect(row).toHaveTextContent('ส่วนลด');
        expect(row).toHaveTextContent('33');
    });

    it('BR-25: offers cancel only on orders without a slip, and view slip on every row that has a slip', () => {
        const awaiting = item({id: 'a', status: 'AWAITING_PAYMENT', reviewedAt: null, planName: 'Starter'});
        const pending = item({id: 'c', status: 'PENDING', reviewedAt: null});
        render(<PlanPurchaseHistory initialHistory={{items: [awaiting, item({id: 'b'}), pending], total: 3}}
                                    onCancel={onCancel} onViewSlip={onViewSlip}/>);

        expect(within(desktopRow('b')).queryByRole('button', {name: 'ยกเลิก'})).not.toBeInTheDocument();
        expect(within(desktopRow('c')).queryByRole('button', {name: 'ยกเลิก'})).not.toBeInTheDocument();
        expect(within(desktopRow('c')).getByRole('button', {name: 'ดูสลิป'})).toBeInTheDocument();
        fireEvent.click(within(desktopRow('a')).getByRole('button', {name: 'ยกเลิก'}));
        expect(onCancel).toHaveBeenCalledWith(awaiting);

        fireEvent.click(within(desktopRow('b')).getByRole('button', {name: 'ดูสลิป'}));
        expect(onViewSlip).toHaveBeenCalledWith(expect.objectContaining({id: 'b'}));
    });

    it('load more appends the next page and hides itself once everything is loaded', async () => {
        vi.mocked(tenantPlanPurchaseHistoryListAction).mockResolvedValueOnce({items: [item({id: 'b'})], total: 2});
        render(<PlanPurchaseHistory initialHistory={{items: [item({id: 'a'})], total: 2}} onCancel={onCancel} onViewSlip={onViewSlip}/>);

        fireEvent.click(screen.getByRole('button', {name: 'โหลดเพิ่ม'}));

        await waitFor(() => expect(desktopRow('b')).toBeInTheDocument());
        expect(tenantPlanPurchaseHistoryListAction).toHaveBeenCalledWith({skip: 1});
        expect(desktopRow('a')).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: 'โหลดเพิ่ม'})).not.toBeInTheDocument();
    });

    it('disables view slip on the row whose slip is being signed', () => {
        render(<PlanPurchaseHistory initialHistory={{items: [item({id: 'a'}), item({id: 'b'})], total: 2}} slipLoadingId="a"
                                    onCancel={onCancel} onViewSlip={onViewSlip}/>);

        expect(within(desktopRow('a')).getByRole('button', {name: 'ดูสลิป'})).toBeDisabled();
        expect(within(desktopRow('b')).getByRole('button', {name: 'ดูสลิป'})).toBeEnabled();
    });

    // APP-18 — docs/feature/launch/phase1-sales-launch.md § 3
    it('APP-18: shows the order number and links every row to its order page', () => {
        render(<PlanPurchaseHistory initialHistory={{items: [item({id: 'b', orderNo: 'PO000042'})], total: 1}} onCancel={onCancel} onViewSlip={onViewSlip}/>);

        expect(desktopRow('b')).toHaveTextContent('PO000042');
        expect(within(desktopRow('b')).getByRole('link', {name: 'ดูใบสั่งซื้อ'})).toHaveAttribute('href', '/settings/plan/orders/b');
    });

    it('APP-18: an awaiting-payment order can be canceled but has no slip to view; past its expiry it reads "หมดอายุ"', () => {
        const awaiting = item({id: 'a', status: 'AWAITING_PAYMENT', reviewedAt: null, expiresAt: new Date(Date.now() + 86_400_000)});
        const expired = item({id: 'e', status: 'AWAITING_PAYMENT', reviewedAt: null, expiresAt: new Date(Date.now() - 1000)});
        render(<PlanPurchaseHistory initialHistory={{items: [awaiting, expired], total: 2}} onCancel={onCancel} onViewSlip={onViewSlip}/>);

        expect(desktopRow('a')).toHaveTextContent('รอชำระ');
        expect(within(desktopRow('a')).queryByRole('button', {name: 'ดูสลิป'})).not.toBeInTheDocument();
        expect(within(desktopRow('a')).getByRole('button', {name: 'ยกเลิก'})).toBeInTheDocument();

        expect(desktopRow('e')).toHaveTextContent('หมดอายุ');
        expect(within(desktopRow('e')).queryByRole('button', {name: 'ยกเลิก'})).not.toBeInTheDocument();
    });
});
