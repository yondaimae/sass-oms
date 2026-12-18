// contract ของ tenant ต่อ platformAdmin — ข้อมูลผู้ขายที่พิมพ์บนใบเสร็จรับเงิน (implement โดย PlatformAdminPublicService)
// แอดมินแก้ที่ /admin/payment-settings — อ่านค่าสดทุกครั้ง ห้าม cache docs/feature/tenant/plan-purchase-receipt.md (D1)
export interface PlatformSellerProfile {
    brandName: string | null;
    legalName: string | null;
    address: string | null;
    email: string | null;
    lineId: string | null;
}

export interface IPlatformSellerRepository {
    // null = แอดมินยังไม่เคยตั้งค่า
    findSellerProfile(): Promise<PlatformSellerProfile | null>;
}
