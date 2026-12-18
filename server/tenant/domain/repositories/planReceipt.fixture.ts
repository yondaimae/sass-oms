import {PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";

// ใบเสร็จตัวอย่างสำหรับ spec — docs/feature/tenant/plan-purchase-receipt.md
export const makePlanReceipt = (overrides: Partial<PlanReceipt> = {}): PlanReceipt => ({
    id: 'receipt-1',
    receiptNo: 'RC000001',
    purchaseId: 'purchase-1',
    tenantId: 'tenant-1',
    issuedAt: new Date('2026-11-21T03:00:00.000Z'),
    seller: {brandName: 'CodeNormal', legalName: 'นายทดสอบ ใจดี', address: '1 ถนนสุขุมวิท กรุงเทพฯ', email: 'hello@example.com', lineId: '@codenormal'},
    buyer: {dormName: 'หอพักสุขใจ', ownerName: 'สมชาย เจ้าของหอ'},
    orderNo: 'PO000012',
    planName: 'Starter',
    kind: 'RENEWAL',
    periodStart: new Date('2026-11-30T17:00:00.000Z'),
    periodEnd: new Date('2026-12-30T17:00:00.000Z'),
    billingPeriodDays: 30,
    listPrice: 249,
    creditAmount: 0,
    amount: 249,
    paymentMethod: 'BANK_TRANSFER',
    slipSubmittedAt: new Date('2026-11-20T10:00:00.000Z'),
    paidAt: new Date('2026-11-21T03:00:00.000Z'),
    replacesReceiptId: null,
    voidedAt: null,
    voidReason: null,
    ...overrides,
});
