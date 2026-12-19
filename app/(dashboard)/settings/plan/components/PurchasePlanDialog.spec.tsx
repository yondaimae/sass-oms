// @vitest-environment jsdom
import {afterEach, beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import type {ComponentProps} from 'react';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';

const push = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push})}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchase.action', () => ({tenantPlanPurchaseAction: vi.fn()}));
vi.mock('sonner', () => ({toast: {success: vi.fn(), error: vi.fn()}}));

import {tenantPlanPurchaseAction} from '@/server/tenant/infrastructure/actions/tenantPlanPurchase.action';
import {PurchasePlanDialog} from './PurchasePlanDialog';

// APP-18 — ขั้นยืนยันราคา (docs/feature/launch/phase1-sales-launch.md § 3)
const plan = {id: 'Basic', name: 'Basic', price: 100, billingPeriodDays: 30, limits: {workspaces: 2, users: 3}};
const starterPlan = {id: 'Starter', name: 'Starter', price: 200, billingPeriodDays: 30, limits: {workspaces: 1, users: 3}};

const newQuote = {allowed: true as const, kind: 'NEW' as const, amountDue: 100, creditAmount: 0, remainingDays: 0, newPeriodDays: 30};
const renewalQuote = {allowed: true as const, kind: 'RENEWAL' as const, amountDue: 100, creditAmount: 0, remainingDays: 5, newPeriodDays: 30};
const upgradeQuote = {allowed: true as const, kind: 'UPGRADE' as const, amountDue: 167, creditAmount: 33, remainingDays: 10, newPeriodDays: 30};

const renderDialog = (targetPlan: typeof plan, quote?: ComponentProps<typeof PurchasePlanDialog>['quote'], estimatedPeriodEnd: Date | null = null) =>
    render(<PurchasePlanDialog plan={targetPlan} quote={quote} estimatedPeriodEnd={estimatedPeriodEnd} onClose={vi.fn()}/>);

describe('PurchasePlanDialog (confirm price)', () => {
    beforeAll(async () => {
        if (!i18next.isInitialized) await i18next.init(getOptions());
    });
    beforeEach(() => vi.clearAllMocks());
    afterEach(cleanup);

    it('Rule A: shows the price without creating an order until the owner confirms', () => {
        renderDialog(plan, newQuote);

        expect(screen.getByTestId('amount-due')).toHaveTextContent('100');
        expect(tenantPlanPurchaseAction).not.toHaveBeenCalled();
        // ไม่มีช่องแนบสลิปในขั้นนี้แล้ว — แนบที่ใบสั่งซื้อ
        expect(document.body.querySelector('input[type="file"]')).toBeNull();
    });

    it('confirming issues the order with only the planId and opens the new order page', async () => {
        vi.mocked(tenantPlanPurchaseAction).mockResolvedValue({id: 'order-1', orderNo: 'PO000001'});
        renderDialog(plan, newQuote);

        fireEvent.click(screen.getByRole('button', {name: /ยืนยันและออกใบสั่งซื้อ/}));

        await waitFor(() => expect(push).toHaveBeenCalledWith('/settings/plan/orders/order-1'));
        expect(tenantPlanPurchaseAction).toHaveBeenCalledWith({planId: 'Basic'});
    });

    it('stays on the dialog when the order cannot be issued (e.g. another order is still open)', async () => {
        vi.mocked(tenantPlanPurchaseAction).mockResolvedValue({success: false, code: 'error.tenant.planPurchasePendingExists', statusCode: 400, message: 'x'} as never);
        renderDialog(plan, newQuote);

        fireEvent.click(screen.getByRole('button', {name: /ยืนยันและออกใบสั่งซื้อ/}));

        await waitFor(() => expect(tenantPlanPurchaseAction).toHaveBeenCalled());
        expect(push).not.toHaveBeenCalled();
    });

    it('shows the plan quotas and the estimated end date if approved today (D2)', () => {
        renderDialog(plan, newQuote, new Date('2026-11-20T00:00:00.000Z'));

        expect(screen.getByTestId('confirm-limits')).toHaveTextContent('2');
        expect(screen.getByTestId('confirm-limits')).toHaveTextContent('3');
        // S2a — ตัดโควตาห้องออก
        expect(screen.getByTestId('confirm-limits')).not.toHaveTextContent('ห้อง');
        expect(screen.getByTestId('estimated-period-end')).toHaveTextContent('2569');
    });

    it('Rule N: a renewal quote says it renews, explains how the new period is counted, and charges the full price', () => {
        renderDialog(plan, renewalQuote);

        expect(screen.getByText('ต่ออายุแผน Basic')).toBeInTheDocument();
        expect(screen.getByTestId('renewal-note')).toHaveTextContent('นับต่อจากวันสิ้นสุดเดิม');
        expect(screen.getByTestId('renewal-note')).toHaveTextContent('นับจากวันที่อนุมัติ');
        expect(screen.getByTestId('amount-due')).toHaveTextContent('100');
        expect(screen.queryByTestId('credit-line')).not.toBeInTheDocument();
    });

    // BR-14 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-14: a renewal at a locked price below the list price says the customer keeps their original price', () => {
        renderDialog(plan, {...renewalQuote, amountDue: 79});

        expect(screen.getByTestId('locked-price-line')).toHaveTextContent('ราคาเดิมที่คุณซื้อไว้');
        expect(screen.getByTestId('amount-due')).toHaveTextContent('79');
    });

    it('BR-14: a renewal at the list price shows no locked-price line', () => {
        renderDialog(plan, renewalQuote);
        expect(screen.queryByTestId('locked-price-line')).not.toBeInTheDocument();
    });

    it('Rule B: upgrade confirmation shows credit and net amount equal to evaluatePlanChange', () => {
        renderDialog(starterPlan, upgradeQuote);

        expect(screen.getByText('อัปเกรดเป็นแผน Starter')).toBeInTheDocument();
        expect(screen.getByTestId('credit-line')).toHaveTextContent('33');
        expect(screen.getByTestId('credit-line')).toHaveTextContent('ส่วนลดจากวันที่เหลือ 10 วัน');
        expect(screen.getByTestId('amount-due')).toHaveTextContent('167');
        expect(screen.getByTestId('upgrade-note')).toHaveTextContent('นับจากวันที่อนุมัติ');
        expect(screen.getByTestId('upgrade-note')).toHaveTextContent('ส่วนลดจะลดลงทุกวัน');
    });

    it('Rule T: a first-time purchase (kind NEW) shows no renewal or upgrade wording', () => {
        renderDialog(plan, newQuote);

        expect(screen.getByText('ซื้อแผน Basic')).toBeInTheDocument();
        expect(screen.queryByTestId('renewal-note')).not.toBeInTheDocument();
        expect(screen.queryByTestId('upgrade-note')).not.toBeInTheDocument();
        expect(screen.queryByTestId('credit-line')).not.toBeInTheDocument();
    });

    it('falls back to the plan price when no quote is available (quote fetch failed) instead of breaking', () => {
        renderDialog(plan, undefined);

        expect(screen.getByText('ซื้อแผน Basic')).toBeInTheDocument();
        expect(screen.getByTestId('amount-due')).toHaveTextContent('100');
    });
});
