// @vitest-environment jsdom
import {afterEach, beforeAll, describe, expect, it} from 'vitest';
import {cleanup, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {PlanReceiptSheet} from './PlanReceiptSheet';
import {makePlanReceipt} from '@/server/tenant/domain/repositories/planReceipt.fixture';
import {RECEIPT_FORBIDDEN_WORDS} from '@/server/tenant/domain/services/planReceipt.service';

// ใบเสร็จรับเงิน (A4) — docs/feature/tenant/plan-purchase-receipt.md (Rule D, F)
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';

// ป้ายข้อความผ่าน t(...) — ต้อง init i18next ก่อน (pattern เดียวกับ plan-page-client.spec.tsx)
beforeAll(async () => {
    if (!i18next.isInitialized) {
        await i18next.init(getOptions());
    }
});

afterEach(cleanup);

describe('PlanReceiptSheet', () => {
    it('shows title, number, issue date, seller, buyer, item with period, amount, payment and the PO reference', () => {
        render(<PlanReceiptSheet receipt={makePlanReceipt()} replacedReceiptNo={null}/>);

        expect(screen.getByRole('heading', {name: 'ใบเสร็จรับเงิน'})).toBeInTheDocument();
        expect(screen.getByTestId('receipt-no')).toHaveTextContent('RC000001');
        expect(screen.getByTestId('receipt-issued-at')).toHaveTextContent('21 พฤศจิกายน 2569');
        const seller = screen.getByTestId('receipt-seller');
        for (const text of ['CodeNormal', 'นายทดสอบ ใจดี', '1 ถนนสุขุมวิท กรุงเทพฯ', 'hello@example.com', '@codenormal']) {
            expect(seller).toHaveTextContent(text);
        }
        const buyer = screen.getByTestId('receipt-buyer');
        expect(buyer).toHaveTextContent('หอพักสุขใจ');
        expect(buyer).toHaveTextContent('สมชาย เจ้าของหอ');
        const item = screen.getByTestId('receipt-item');
        expect(item).toHaveTextContent('ต่ออายุแผน Starter');
        expect(item).toHaveTextContent('1 ธันวาคม 2569 – 31 ธันวาคม 2569');
        expect(screen.getByTestId('receipt-total')).toHaveTextContent('249.00');
        expect(screen.getByTestId('receipt-total-text')).toHaveTextContent('สองร้อยสี่สิบเก้าบาทถ้วน');
        const payment = screen.getByTestId('receipt-payment');
        expect(payment).toHaveTextContent('โอนเงินผ่านธนาคาร');
        expect(payment).toHaveTextContent('21 พฤศจิกายน 2569');
        expect(screen.getByTestId('receipt-order-ref')).toHaveTextContent('PO000012');
        expect(screen.queryByTestId('receipt-void')).not.toBeInTheDocument();
    });

    it('lists the upgrade credit as a discount line under the plan price', () => {
        render(<PlanReceiptSheet receipt={makePlanReceipt({kind: 'UPGRADE', listPrice: 249, creditAmount: 40, amount: 209})} replacedReceiptNo={null}/>);
        expect(screen.getByTestId('receipt-credit')).toHaveTextContent('-40.00');
        expect(screen.getByTestId('receipt-total')).toHaveTextContent('209.00');
    });

    it('Rule D: stamps a voided receipt as void with the reason', () => {
        render(<PlanReceiptSheet receipt={makePlanReceipt({voidedAt: new Date('2026-11-22T03:00:00.000Z'), voidReason: 'ชื่อหอผิด'})} replacedReceiptNo={null}/>);
        const stamp = screen.getByTestId('receipt-void');
        expect(stamp).toHaveTextContent('ยกเลิก');
        expect(stamp).toHaveTextContent('ชื่อหอผิด');
    });

    it('Rule D: a reissued receipt names the receipt it replaces', () => {
        render(<PlanReceiptSheet receipt={makePlanReceipt({receiptNo: 'RC000002', replacesReceiptId: 'r-1'})} replacedReceiptNo="RC000001"/>);
        expect(screen.getByTestId('receipt-replaces')).toHaveTextContent('RC000001');
    });

    it('omits contact lines the seller did not set', () => {
        const receipt = makePlanReceipt();
        render(<PlanReceiptSheet receipt={{...receipt, seller: {...receipt.seller, email: null}}} replacedReceiptNo={null}/>);
        expect(screen.getByTestId('receipt-seller')).not.toHaveTextContent('อีเมล');
    });

    it.each([
        ['normal', makePlanReceipt()],
        ['upgrade with credit', makePlanReceipt({kind: 'UPGRADE', creditAmount: 40, amount: 209})],
        ['voided', makePlanReceipt({voidedAt: new Date(), voidReason: 'คืนเงิน'})],
    ])('Rule F: never renders บริษัท, ใบกำกับภาษี, ภาษี or VAT (%s)', (_label, receipt) => {
        const {container} = render(<PlanReceiptSheet receipt={receipt} replacedReceiptNo={null}/>);
        for (const pattern of RECEIPT_FORBIDDEN_WORDS) {
            expect(container.textContent ?? '').not.toMatch(pattern);
        }
    });
});
