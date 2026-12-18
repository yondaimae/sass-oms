// @vitest-environment jsdom
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {cleanup, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('next/navigation', () => ({useRouter: () => ({refresh: vi.fn(), push: vi.fn()})}));
vi.mock('@/server/storage/infrastructure/actions/storageUpload.action', () => ({storageUploadAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseSlipAttach.action', () => ({tenantPlanPurchaseSlipAttachAction: vi.fn()}));
vi.mock('@/server/tenant/infrastructure/actions/tenantPlanPurchaseCancel.action', () => ({tenantPlanPurchaseCancelAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn(), dismiss: vi.fn()})}));

import {OrderPageClient} from './order-page-client';
import type {PlanOrderDetail} from '@/server/tenant/applications/tenant-plan-purchase-read/tenantPlanPurchaseRead.orchestrator';
import {RECEIPT_FORBIDDEN_WORDS} from '@/server/tenant/domain/services/planReceipt.service';

// หน้าใบสั่งซื้อ — ผู้ขาย/ผู้ซื้อ/ช่วงวันที่จริง/การชำระ docs/feature/tenant/plan-purchase-receipt.md (Rule E, F, G, H)
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';

// ป้ายข้อความผ่าน t(...) — ต้อง init i18next ก่อน (pattern เดียวกับ plan-page-client.spec.tsx)
beforeAll(async () => {
    if (!i18next.isInitialized) {
        await i18next.init(getOptions());
    }
});

afterEach(cleanup);

const SELLER = {brandName: 'CodeNormal', legalName: 'นายทดสอบ ใจดี', address: '1 ถนนสุขุมวิท กรุงเทพฯ', email: 'hello@example.com', lineId: '@codenormal'};
const CHANNEL = {accountName: 'นายทดสอบ ใจดี', bankName: 'ธนาคารตัวอย่าง', accountNumber: '000-0-00000-0', promptPayId: null, lineOaUrl: null};

const order = (overrides: Partial<PlanOrderDetail> = {}): PlanOrderDetail => ({
    id: 'purchase-1', orderNo: 'PO000012', status: 'PENDING', isExpired: false, planName: 'Starter', fromPlanName: 'Starter',
    kind: 'RENEWAL', amount: 249, listPrice: 249, creditAmount: 0, billingPeriodDays: 30,
    createdAt: new Date('2026-11-19T03:00:00.000Z'), expiresAt: new Date('2026-11-22T03:00:00.000Z'),
    slipSubmittedAt: new Date('2026-11-20T10:00:00.000Z'), hasSlip: true, rejectReason: null, reviewedAt: null,
    buyer: {dormName: 'หอพักสุขใจ', ownerName: 'สมชาย เจ้าของหอ'},
    periodStart: null, periodEnd: null, fromPeriodEnd: new Date('2026-11-30T17:00:00.000Z'),
    paymentMethod: 'BANK_TRANSFER', activeReceiptNo: null,
    ...overrides,
});

const APPROVED = {
    status: 'APPROVED' as const, reviewedAt: new Date('2026-11-21T03:00:00.000Z'),
    periodStart: new Date('2026-11-30T17:00:00.000Z'), periodEnd: new Date('2026-12-30T17:00:00.000Z'), activeReceiptNo: 'RC000001',
};

const renderOrder = (overrides: Partial<PlanOrderDetail> = {}) =>
    render(<OrderPageClient order={order(overrides)} paymentChannel={CHANNEL} seller={SELLER} slipUrl={null}/>);

describe('OrderPageClient — seller, buyer, period and payment', () => {
    it('shows the seller brand, legal name and contacts, and the buyer dorm and owner', () => {
        renderOrder();
        const seller = screen.getByTestId('order-seller');
        expect(seller).toHaveTextContent('CodeNormal');
        expect(seller).toHaveTextContent('นายทดสอบ ใจดี');
        expect(seller).toHaveTextContent('1 ถนนสุขุมวิท กรุงเทพฯ');
        expect(seller).toHaveTextContent('hello@example.com');
        expect(seller).toHaveTextContent('@codenormal');
        const buyer = screen.getByTestId('order-buyer');
        expect(buyer).toHaveTextContent('หอพักสุขใจ');
        expect(buyer).toHaveTextContent('สมชาย เจ้าของหอ');
    });

    it('Rule E: before approval a renewal says it continues from the current end date', () => {
        renderOrder();
        expect(screen.getByTestId('order-period')).toHaveTextContent('30 วัน ต่อจากวันที่ 1 ธันวาคม 2569');
    });

    it('Rule E: before approval a new plan says it starts on the approval date', () => {
        renderOrder({kind: 'NEW', fromPeriodEnd: null});
        expect(screen.getByTestId('order-period')).toHaveTextContent('30 วัน นับจากวันที่อนุมัติ');
    });

    it('Rule E: after approval shows the actual start–end dates in Thai (Bangkok time, Buddhist year)', () => {
        renderOrder(APPROVED);
        expect(screen.getByTestId('order-period')).toHaveTextContent('1 ธันวาคม 2569 – 31 ธันวาคม 2569');
    });

    it('shows the payment details: slip date, bank transfer and the approval date', () => {
        renderOrder(APPROVED);
        const payment = screen.getByTestId('order-payment');
        expect(payment).toHaveTextContent('โอนเงินผ่านธนาคาร');
        expect(payment).toHaveTextContent('20 พฤศจิกายน 2569');
        expect(payment).toHaveTextContent('21 พฤศจิกายน 2569');
    });

    it('Rule H: labels the total ยอดที่ต้องชำระ before approval', () => {
        renderOrder();
        expect(screen.getByTestId('order-total-label')).toHaveTextContent('ยอดที่ต้องชำระ');
    });

    it('Rule H: labels the total ยอดชำระแล้ว after approval', () => {
        renderOrder(APPROVED);
        expect(screen.getByTestId('order-total-label')).toHaveTextContent('ยอดชำระแล้ว');
    });
});

describe('OrderPageClient — receipt button', () => {
    it('Rule G: links to the receipt once the order is approved', () => {
        renderOrder(APPROVED);
        expect(screen.getByRole('link', {name: /ดูใบเสร็จรับเงิน/})).toHaveAttribute('href', '/settings/plan/orders/purchase-1/receipt');
    });

    it.each(['AWAITING_PAYMENT', 'PENDING', 'CANCELED'] as const)('Rule G: hides the receipt button while the order is %s', (status) => {
        renderOrder({status});
        expect(screen.queryByRole('link', {name: /ดูใบเสร็จรับเงิน/})).not.toBeInTheDocument();
    });

    it('D2: hides the receipt button for an order approved before receipts existed', () => {
        renderOrder({...APPROVED, activeReceiptNo: null});
        expect(screen.queryByRole('link', {name: /ดูใบเสร็จรับเงิน/})).not.toBeInTheDocument();
    });
});

describe('OrderPageClient — wording', () => {
    it.each([
        ['awaiting payment', {status: 'AWAITING_PAYMENT' as const, hasSlip: false}],
        ['pending', {}],
        ['approved', APPROVED],
        ['upgrade with credit', {...APPROVED, kind: 'UPGRADE' as const, creditAmount: 40, amount: 209}],
    ])('Rule F: never renders บริษัท, ใบกำกับภาษี or VAT (%s)', (_label, overrides) => {
        const {container} = renderOrder(overrides);
        const text = container.textContent ?? '';
        for (const pattern of RECEIPT_FORBIDDEN_WORDS) {
            expect(text).not.toMatch(pattern);
        }
    });
});
