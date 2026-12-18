// K9 — ข้อความชั่วคราวทั้งหมดของงานข้ามขั้นช่องทางชำระเงิน รวมไว้ที่เดียว (Norm แทนได้ทีเดียวใน task N13)
// ดู docs/keen/k9-onboarding-skip-payment-plan.md
export const contentPaymentSetupKey = {
    paymentSetupSkipButton: 'content.paymentSetup.paymentSetupSkipButton',
    paymentSetupExplanation: 'content.paymentSetup.paymentSetupExplanation',
    // K9-2 — ใบแจ้งหนี้ผู้เช่า (รูปแชร์ + พิมพ์) เมื่อไม่มีช่องทางชำระเงินที่เปิดใช้
    paymentSetupPayOwnerTitle: 'content.paymentSetup.paymentSetupPayOwnerTitle',
    paymentSetupPayOwnerPhone: 'content.paymentSetup.paymentSetupPayOwnerPhone',
    // K9-2 — หน้าดูบิล/บิลตัวอย่างฝั่งเจ้าของ
    paymentSetupOwnerPlaceholder: 'content.paymentSetup.paymentSetupOwnerPlaceholder',
    paymentSetupOwnerPlaceholderLink: 'content.paymentSetup.paymentSetupOwnerPlaceholderLink',
    // K9-3 — แถบเหลืองหน้าออกบิล + บรรทัดเตือนในกล่องเผยแพร่ทั้งหมด (ใช้ข้อความเดียวกัน)
    paymentSetupNoPaymentWarning: 'content.paymentSetup.paymentSetupNoPaymentWarning',
    // K9-3 — แถบเตือนบนแดชบอร์ด
    paymentSetupBannerTitle: 'content.paymentSetup.paymentSetupBannerTitle',
    paymentSetupBannerMessage: 'content.paymentSetup.paymentSetupBannerMessage',
    paymentSetupBannerButton: 'content.paymentSetup.paymentSetupBannerButton',
} as const
export type ContentPaymentSetupKey =
    (typeof contentPaymentSetupKey)[keyof typeof contentPaymentSetupKey];
