import {PlanChangeKind} from "@/server/tenant/domain/services/planChangePricing.service";

// ใบเสร็จรับเงินค่าแผน — docs/feature/tenant/plan-purchase-receipt.md
// ผู้ขายที่ครบแล้ว (ผ่าน toReceiptSeller) — snapshot ลงใบตอนออก
export interface PlanReceiptSeller {
    brandName: string;
    legalName: string;
    address: string;
    email: string | null;
    lineId: string | null;
}

export type PlanReceiptPaymentMethod = 'BANK_TRANSFER';

// ใบเสร็จที่ออกแล้ว — ทุก field เป็น snapshot ณ ตอนออก (ไม่ผันตามข้อมูลผู้ขาย/หอ/แผนที่แก้ทีหลัง)
export interface PlanReceipt {
    id: string;
    receiptNo: string;
    purchaseId: string;
    tenantId: string;
    issuedAt: Date;
    seller: PlanReceiptSeller;
    buyer: { dormName: string; ownerName: string };
    orderNo: string;
    planName: string;
    kind: PlanChangeKind;
    periodStart: Date;
    periodEnd: Date;
    billingPeriodDays: number;
    listPrice: number;
    creditAmount: number;
    amount: number;
    paymentMethod: PlanReceiptPaymentMethod;
    slipSubmittedAt: Date | null; // วันที่แจ้งโอน
    paidAt: Date; // วันที่รับชำระ (= วันที่อนุมัติ)
    replacesReceiptId: string | null;
    voidedAt: Date | null;
    voidReason: string | null;
}

// ข้อมูลที่ผู้เรียกต้องหามาให้ (ข้าม domain) — ที่เหลือ (แผน, ยอด, ช่วงวันที่, ชื่อหอ) repository อ่านจากใบสั่งซื้อใน transaction เดียวกับที่ออก
export interface PlanReceiptIssueInput {
    seller: PlanReceiptSeller;
    buyerOwnerName: string;
    issuedBy: string; // platform admin
}

export interface IPlanReceiptRepository {
    // tenant-scoped (resolve tenant จาก workSpaceId ของ session) — ใบล่าสุดก่อน, รวมใบที่ void แล้ว; ใบของ tenant อื่น = []
    listByPurchaseForWorkSpace(workSpaceId: string, purchaseId: string): Promise<PlanReceipt[]>;

    // แอดมิน — ทุกใบของใบสั่งซื้อ ใบล่าสุดก่อน
    listByPurchase(purchaseId: string): Promise<PlanReceipt[]>;

    // void แบบมีเงื่อนไข (ครั้งเดียว) — null = ไม่มีใบนี้, 'ALREADY_VOID' = void ไปแล้ว
    voidReceipt(receiptId: string, actorId: string, reason: string): Promise<PlanReceipt | null | 'ALREADY_VOID'>;

    // ออกใบใหม่ใน transaction ที่ lock ใบสั่งซื้อ — 'ACTIVE_EXISTS' = ยังมีใบที่ไม่ void อยู่ (ไม่ใช้เลข)
    reissue(purchaseId: string, input: PlanReceiptIssueInput, replacesReceiptId: string | null): Promise<PlanReceipt | 'ACTIVE_EXISTS'>;
}
