import {prisma} from "@/server/share/libs/prisma";
import {readPII, writePII} from "@/server/share/libs/crypto/piiField";

// ใบเสร็จรับเงิน E2E — อนุมัติต้องมีข้อมูลผู้ขายครบ (D5) แต่ DB dev อาจยังไม่ได้ตั้ง: เติมค่าทดสอบเฉพาะตอนไม่ครบ แล้วคืนค่าเดิม (ค่าดิบที่เข้ารหัสแล้ว) หลังรัน
// docs/feature/tenant/plan-purchase-receipt.md
const SETTING_ID = 'default';
const TABLE = 'PlatformPaymentSetting';
const SELLER_COLUMNS = {sellerBrandName: true, sellerLegalName: true, sellerAddress: true, sellerEmail: true, sellerLineId: true} as const;

type SellerColumns = { [K in keyof typeof SELLER_COLUMNS]: string | null };

export interface SellerSettingSnapshot {
    existed: boolean;
    raw: SellerColumns | null; // null = ไม่ได้แก้ (ครบอยู่แล้ว) ไม่ต้องคืน
}

const E2E_SELLER = {
    sellerBrandName: 'CodeNormal',
    sellerLegalName: 'E2E ผู้ขายทดสอบ',
    sellerAddress: 'E2E 1 ถนนทดสอบ กรุงเทพฯ',
    sellerEmail: 'e2e-seller@example.com',
    sellerLineId: '@e2e',
};

export async function ensureSellerSetting(): Promise<SellerSettingSnapshot> {
    const row = await prisma.platformPaymentSetting.findUnique({where: {id: SETTING_ID}, select: SELLER_COLUMNS});
    const plain = (field: keyof SellerColumns) => (field === 'sellerBrandName' ? row?.[field] : readPII(row?.[field] ?? null, {table: TABLE, field}))?.trim();
    const complete = !!row && !!plain('sellerBrandName') && !!plain('sellerLegalName') && !!plain('sellerAddress')
        && (!!plain('sellerEmail') || !!plain('sellerLineId'));
    if (complete) return {existed: true, raw: null};

    const data = {
        sellerBrandName: E2E_SELLER.sellerBrandName,
        sellerLegalName: writePII(E2E_SELLER.sellerLegalName),
        sellerAddress: writePII(E2E_SELLER.sellerAddress),
        sellerEmail: writePII(E2E_SELLER.sellerEmail),
        sellerLineId: writePII(E2E_SELLER.sellerLineId),
    };
    await prisma.platformPaymentSetting.upsert({where: {id: SETTING_ID}, create: {id: SETTING_ID, ...data}, update: data});
    return {existed: !!row, raw: row ? {...row} : null};
}

export async function restoreSellerSetting(snapshot: SellerSettingSnapshot): Promise<void> {
    if (snapshot.existed && snapshot.raw === null) return;
    if (!snapshot.existed) {
        await prisma.platformPaymentSetting.delete({where: {id: SETTING_ID}});
        return;
    }
    await prisma.platformPaymentSetting.update({where: {id: SETTING_ID}, data: snapshot.raw!});
}

// ใบเสร็จที่ใช้งานอยู่ของใบสั่งซื้อ (ถอดรหัสแล้ว) — spec เทียบหน้าใบเสร็จกับค่าจริงใน DB
export async function findActiveReceipt(purchaseId: string) {
    const row = await prisma.planPurchaseReceipt.findFirst({where: {purchaseId, voidedAt: null}});
    if (!row) return null;
    return {
        receiptNo: row.receiptNo,
        sellerBrandName: row.sellerBrandName,
        sellerLegalName: readPII(row.sellerLegalName, {table: 'PlanPurchaseReceipt', field: 'sellerLegalName'}),
        buyerDormName: row.buyerDormName,
        orderNo: row.orderNo,
        planName: row.planName,
        amount: row.amount.toNumber(),
        periodStart: row.periodStart,
        periodEnd: row.periodEnd,
    };
}
