// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';

const push = vi.fn();
const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push, refresh})}));
vi.mock('@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseApprove.action', () => ({adminTenantPlanPurchaseApproveAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseReject.action', () => ({adminTenantPlanPurchaseRejectAction: vi.fn()}));
vi.mock('sonner', () => ({toast: {success: vi.fn(), error: vi.fn()}}));

import {adminTenantPlanPurchaseApproveAction} from '@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseApprove.action';
import {adminTenantPlanPurchaseRejectAction} from '@/server/tenant/infrastructure/actions/adminTenantPlanPurchaseReject.action';
import {PlanPurchasesPageClient} from './plan-purchases-page-client';

const item = (overrides: Record<string, unknown> = {}) => ({
    id: 'p-1', orderNo: 'PO000007', tenantId: 't-1', tenantName: 'Default', workSpaceId: 'ws-1', workSpaceNames: ['อาคาร A', 'อาคาร B'],
    submitter: {name: 'สมชาย ใจดี', email: 'somchai@example.com'},
    planId: 'Basic', planName: 'Basic', amount: 1500, billingPeriodDays: 30, status: 'PENDING',
    slipPath: 'plan-purchases/ws-1/a.png', slipBucket: 'platFormSlip', note: 'โอนกสิกร', submitterProfileId: 'owner-1',
    createdAt: new Date('2026-09-24T03:00:00.000Z'), reviewedAt: null, rejectReason: null, slipSignedUrl: 'https://signed/a.png',
    listPrice: 1500, expiresAt: null, slipSubmittedAt: new Date('2026-09-24T03:00:00.000Z'),
    kind: 'NEW', creditAmount: 0, fromPlanId: null, fromPlanName: null, fromPeriodEnd: null,
    slipSha256: null, duplicateSlipOrderNos: [],
    ...overrides,
});

const renderClient = (items: unknown[], status = 'PENDING') =>
    render(<PlanPurchasesPageClient initialData={{items: items as never, total: items.length}} status={status as never} page={1} pageSize={20}/>);

describe('PlanPurchasesPageClient', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(cleanup);

    it('Rule S: identifies each purchase by who submitted it (name + email) and its workspaces — never by the "Default" tenant placeholder', () => {
        renderClient([item()]);
        const row = screen.getByTestId('purchase-p-1');
        expect(row).toHaveTextContent('สมชาย ใจดี');
        expect(row).toHaveTextContent('somchai@example.com');
        expect(row).not.toHaveTextContent('Default');
        expect(row).toHaveTextContent('อาคาร A');
        expect(row).toHaveTextContent('อาคาร B');
        expect(row).toHaveTextContent('Basic');
        expect(row).toHaveTextContent('1,500');
        expect(row).toHaveTextContent('โอนกสิกร');
    });

    it('only pending purchases offer approve/reject; reviewed ones show the decision instead', () => {
        renderClient([
            item({id: 'p-1'}),
            item({id: 'p-2', status: 'REJECTED', rejectReason: 'ยอดไม่ตรง', reviewedAt: new Date()}),
        ], 'PENDING');
        expect(within(screen.getByTestId('purchase-p-1')).getByRole('button', {name: 'อนุมัติ'})).toBeInTheDocument();
        expect(within(screen.getByTestId('purchase-p-1')).getByRole('button', {name: 'ไม่อนุมัติ'})).toBeInTheDocument();
        const reviewed = screen.getByTestId('purchase-p-2');
        expect(within(reviewed).queryByRole('button', {name: 'อนุมัติ'})).not.toBeInTheDocument();
        expect(reviewed).toHaveTextContent('ยอดไม่ตรง');
    });

    it('offers a fallback instead of a broken image when the slip could not be signed', () => {
        renderClient([item({slipSignedUrl: null})]);
        expect(within(screen.getByTestId('purchase-p-1')).getByText('ไม่พบไฟล์สลิป')).toBeInTheDocument();
    });

    it('approving asks for confirmation, then calls the approve action with the purchase id and refreshes the list', async () => {
        vi.mocked(adminTenantPlanPurchaseApproveAction).mockResolvedValue({id: 'p-1'});
        renderClient([item()]);

        fireEvent.click(within(screen.getByTestId('purchase-p-1')).getByRole('button', {name: 'อนุมัติ'}));
        expect(adminTenantPlanPurchaseApproveAction).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole('button', {name: 'ยืนยันอนุมัติ'}));

        await waitFor(() => expect(adminTenantPlanPurchaseApproveAction).toHaveBeenCalledWith({purchaseId: 'p-1'}));
        await waitFor(() => expect(refresh).toHaveBeenCalled());
    });

    it('Rule F: rejecting requires a reason — an empty reason never reaches the action', async () => {
        renderClient([item()]);

        fireEvent.click(within(screen.getByTestId('purchase-p-1')).getByRole('button', {name: 'ไม่อนุมัติ'}));
        fireEvent.click(await screen.findByRole('button', {name: 'ยืนยันไม่อนุมัติ'}));

        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(adminTenantPlanPurchaseRejectAction).not.toHaveBeenCalled();
    });

    it('rejecting with a reason calls the reject action and refreshes the list', async () => {
        vi.mocked(adminTenantPlanPurchaseRejectAction).mockResolvedValue({id: 'p-1'});
        renderClient([item()]);

        fireEvent.click(within(screen.getByTestId('purchase-p-1')).getByRole('button', {name: 'ไม่อนุมัติ'}));
        fireEvent.change(await screen.findByLabelText('เหตุผลที่ไม่อนุมัติ'), {target: {value: 'ยอดโอนไม่ตรง'}});
        fireEvent.click(screen.getByRole('button', {name: 'ยืนยันไม่อนุมัติ'}));

        await waitFor(() => expect(adminTenantPlanPurchaseRejectAction).toHaveBeenCalledWith({purchaseId: 'p-1', reason: 'ยอดโอนไม่ตรง'}));
        await waitFor(() => expect(refresh).toHaveBeenCalled());
    });

    it('switching tab navigates to the matching ?status= so the server re-fetches', () => {
        renderClient([item()]);
        // Radix Tabs เปลี่ยนแท็บตอน mousedown (ปุ่มซ้าย) ไม่ใช่ click
        fireEvent.mouseDown(screen.getByRole('tab', {name: /อนุมัติแล้ว/}), {button: 0});
        expect(push).toHaveBeenCalledWith('/admin/plan-purchases?status=APPROVED');
    });

    it('shows an empty state when there is nothing to review', () => {
        renderClient([]);
        expect(screen.getByText('ไม่มีรายการ')).toBeInTheDocument();
    });

    it('Rule S: falls back gracefully when the submitter profile could not be loaded', () => {
        renderClient([item({submitter: null})]);
        const row = screen.getByTestId('purchase-p-1');
        expect(row).toHaveTextContent('ไม่ทราบผู้ส่ง');
        expect(row).toHaveTextContent('อาคาร A');
        expect(row).not.toHaveTextContent('Default');
    });

    it('Rule S: the approve/reject dialogs name the submitter and workspaces, not the "Default" tenant', async () => {
        renderClient([item()]);

        fireEvent.click(within(screen.getByTestId('purchase-p-1')).getByRole('button', {name: 'อนุมัติ'}));
        const approveDialog = await screen.findByRole('dialog');
        expect(approveDialog).toHaveTextContent('สมชาย ใจดี');
        expect(approveDialog).not.toHaveTextContent('Default');
    });

    it('Rule Y: labels a first-time purchase as new, with no old-plan context', () => {
        renderClient([item({kind: 'NEW'})]);
        const row = screen.getByTestId('purchase-p-1');
        expect(row).toHaveTextContent('ซื้อใหม่');
        expect(row).not.toHaveTextContent('→');
    });

    it('Rule Y: labels a renewal and shows the amount as the full plan price (no credit line)', () => {
        renderClient([item({kind: 'RENEWAL', amount: 100, creditAmount: 0})]);
        const row = screen.getByTestId('purchase-p-1');
        expect(row).toHaveTextContent('ต่ออายุ');
        expect(row).not.toHaveTextContent('ส่วนลด');
    });

    it('Rule Y: labels an upgrade, shows the old plan it came from with its end date, and the credit deducted', () => {
        renderClient([item({
            kind: 'UPGRADE', amount: 167, creditAmount: 33,
            fromPlanId: 'Basic', fromPlanName: 'Basic', fromPeriodEnd: new Date('2026-10-07T00:00:00.000Z'),
            planName: 'Starter',
        })]);
        const row = screen.getByTestId('purchase-p-1');
        expect(row).toHaveTextContent('อัปเกรด');
        expect(row).toHaveTextContent('Basic');
        expect(row).toHaveTextContent('Starter');
        expect(row).toHaveTextContent('33');
        expect(row).toHaveTextContent('167');
    });

    it('lists owner-canceled purchases under their own tab without approve/reject', () => {
        renderClient([item({status: 'CANCELED'})], 'CANCELED');
        expect(screen.getByRole('tab', {name: 'ยกเลิกแล้ว'})).toHaveAttribute('data-state', 'active');
        const row = screen.getByTestId('purchase-p-1');
        expect(row).toHaveTextContent('ยกเลิกแล้ว');
        expect(within(row).queryByRole('button', {name: 'อนุมัติ'})).not.toBeInTheDocument();
        expect(within(row).queryByRole('button', {name: 'ไม่อนุมัติ'})).not.toBeInTheDocument();
    });

    // APP-18 — แอดมินอ้างอิงใบด้วยเลขที่ใบสั่งซื้อ (ตรงกับที่ลูกค้าใส่หมายเหตุการโอน)
    it('APP-18: shows the order number on each purchase', () => {
        renderClient([item()]);
        expect(screen.getAllByText(/PO000007/).length).toBeGreaterThan(0);
    });

    // ไฮไลต์สีให้แอดมินแยกได้ทันที: รอตรวจ/รอชำระ = สีเตือน, อัปเกรด = สีของตัวเอง
    it('highlights a purchase waiting for review in the warning color', () => {
        renderClient([item()]);
        expect(within(screen.getByTestId('purchase-p-1')).getByText('รอตรวจสอบ')).toHaveAttribute('data-tone', 'warning');
    });

    it('highlights an unpaid order in the warning color', () => {
        renderClient([item({status: 'AWAITING_PAYMENT', slipPath: null, slipSignedUrl: null, expiresAt: new Date(Date.now() + 86_400_000)})], 'AWAITING_PAYMENT');
        expect(within(screen.getByTestId('purchase-p-1')).getByText('รอชำระ')).toHaveAttribute('data-tone', 'warning');
    });

    it('gives the upgrade kind its own color while new purchases stay plain', () => {
        renderClient([
            item({id: 'p-1', kind: 'UPGRADE', fromPlanId: 'Basic', fromPlanName: 'Basic', planId: 'Starter', planName: 'Starter'}),
            item({id: 'p-2', kind: 'NEW'}),
        ]);
        expect(within(screen.getByTestId('purchase-p-1')).getByText('อัปเกรด')).toHaveAttribute('data-tone', 'upgrade');
        expect(within(screen.getByTestId('purchase-p-2')).getByText('ซื้อใหม่')).not.toHaveAttribute('data-tone');
    });

    // APP-18 — ใบที่ออกแล้วแต่ยังไม่ชำระ แอดมินต้องเห็น (ลูกค้าโทรถาม/โอนแล้วลืมแนบ) แต่ยังตรวจไม่ได้
    it('APP-18: lists issued-but-unpaid orders under their own รอชำระ tab without approve/reject', () => {
        renderClient([item({
            status: 'AWAITING_PAYMENT', slipPath: null, slipSignedUrl: null, slipSubmittedAt: null, note: null,
            expiresAt: new Date(Date.now() + 2 * 86_400_000),
        })], 'AWAITING_PAYMENT');

        expect(screen.getByRole('tab', {name: 'รอชำระ'})).toHaveAttribute('data-state', 'active');
        const row = screen.getByTestId('purchase-p-1');
        expect(row).toHaveTextContent('รอชำระ');
        expect(row).toHaveTextContent('ยังไม่แนบสลิป');
        expect(row).not.toHaveTextContent('ไม่พบไฟล์สลิป');
        expect(within(row).queryByRole('button', {name: 'อนุมัติ'})).not.toBeInTheDocument();
        expect(within(row).queryByRole('button', {name: 'ไม่อนุมัติ'})).not.toBeInTheDocument();
    });

    it('APP-18: an unpaid order past its expiry is labeled expired', () => {
        renderClient([item({
            status: 'AWAITING_PAYMENT', slipPath: null, slipSignedUrl: null, slipSubmittedAt: null,
            expiresAt: new Date(Date.now() - 86_400_000),
        })], 'AWAITING_PAYMENT');

        expect(screen.getByTestId('purchase-p-1')).toHaveTextContent('หมดอายุ');
    });

    it('APP-18: an order sent back after a rejected slip still lets the admin open the previous slip', () => {
        renderClient([item({status: 'AWAITING_PAYMENT', rejectReason: 'ยอดไม่ตรง', expiresAt: new Date(Date.now() + 86_400_000)})], 'AWAITING_PAYMENT');

        const row = screen.getByTestId('purchase-p-1');
        expect(within(row).getByRole('button', {name: /ดูสลิป/})).toBeInTheDocument();
        expect(row).toHaveTextContent('ยอดไม่ตรง');
    });

    // A5 — สลิปเดียวกันถูกแนบกับใบอื่น (docs/fix/security/slip-upload-abuse.md)
    it('Rule K: warns on the row when the same slip was attached to other orders, naming them', () => {
        renderClient([item({duplicateSlipOrderNos: ['PO000003', 'PO000005']})]);
        const warning = within(screen.getByTestId('purchase-p-1')).getByTestId('duplicate-slip');
        expect(warning).toHaveTextContent('สลิปนี้เคยแนบกับ');
        expect(warning).toHaveTextContent('PO000003, PO000005');
    });

    it('Rule K: also shows the warning in the approve dialog, where the admin decides', async () => {
        renderClient([item({duplicateSlipOrderNos: ['PO000003']})]);
        fireEvent.click(within(screen.getByTestId('purchase-p-1')).getByRole('button', {name: 'อนุมัติ'}));
        expect(within(await screen.findByRole('dialog')).getByTestId('duplicate-slip')).toHaveTextContent('PO000003');
    });

    it('shows no warning for a slip not seen on any other order', () => {
        renderClient([item()]);
        expect(screen.queryByTestId('duplicate-slip')).not.toBeInTheDocument();
    });
});
