// ช่องทางรับเงินค่าแผนของแพลตฟอร์ม (APP-01) — แถวเดียวทั้งระบบ ดู docs/feature/launch/phase1-sales-launch.md § 2
// seller* = ข้อมูลผู้ขายบนใบเสร็จรับเงิน (snapshot ลงใบตอนออก) docs/feature/tenant/plan-purchase-receipt.md (D1)
export const PLATFORM_PAYMENT_SETTING_FIELDS = [
    'accountName', 'bankName', 'accountNumber', 'promptPayId', 'lineOaUrl',
    'sellerBrandName', 'sellerLegalName', 'sellerAddress', 'sellerEmail', 'sellerLineId',
] as const;

export type PlatformPaymentSettingField = (typeof PLATFORM_PAYMENT_SETTING_FIELDS)[number];

// null = ช่องที่ไม่ได้ใช้ (เว้นว่าง)
export type PlatformPaymentSetting = Record<PlatformPaymentSettingField, string | null>;

export interface IPlatformPaymentSettingRepository {
    // null = ยังไม่เคยตั้งค่า
    find(): Promise<PlatformPaymentSetting | null>;

    save(setting: PlatformPaymentSetting, actorId: string): Promise<PlatformPaymentSetting>;
}
