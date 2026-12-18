// contract ของ tenant ต่อ platformAdmin (APP-01) — ช่องทางที่ลูกค้าโอนค่าแผน (implement โดย PlatformAdminPublicService)
// ดู docs/feature/launch/phase1-sales-launch.md § 2
export interface PlatformPaymentChannel {
    accountName: string | null;
    bankName: string | null;
    accountNumber: string | null;
    promptPayId: string | null;
    lineOaUrl: string | null;
}

export interface IPlatformPaymentChannelRepository {
    // null = แอดมินยังไม่เคยตั้งค่า
    findPaymentSetting(): Promise<PlatformPaymentChannel | null>;
}
