// K9-1 — สถานะ "ข้ามขั้นช่องทางชำระเงิน" ต่อ workspace (ไม่มีแถว = ไม่ได้ข้าม)
// ดู docs/keen/k9-onboarding-skip-payment-plan.md
export interface IPaymentSetupSettingRepository {
    isSkipped(workSpaceId: string): Promise<boolean>;

    // idempotent — ข้ามซ้ำเก็บ skippedAt/skippedBy ครั้งแรกไว้ (ใช้ดู funnel ภายหลัง)
    markSkipped(workSpaceId: string, actorId?: string): Promise<void>;
}
