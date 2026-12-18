// contract ของ meter ต่อ billing (implement โดย BillingConfigPublicService) — BR-40: จดมิเตอร์ได้เมื่อตั้งค่าครั้งแรกครบแล้ว
export interface ISetupStatusRepository {
    isSetupComplete(workSpaceId: string): Promise<boolean>;
}
