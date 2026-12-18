// field ที่ repository เข้ารหัสด้วย writePII (F5 v2) ต่อ Prisma model — ที่เดียวที่ backfill, reset staging และ guard ของ seed ใช้
// เพิ่ม field เข้ารหัสใหม่ใน repository = เพิ่มที่นี่ด้วย ดู docs/fix/security/encrypt-remaining-pii-f5.md
export const ENCRYPTED_PII_FIELDS = {
    PaymentMethod: ["accountName", "accountNumber", "promptPayId", "qrPayload"],
    WorkSpaces: ["address", "mobile", "phone"],
    PlatformPaymentSetting: ["accountName", "accountNumber", "promptPayId"],
} as const;
