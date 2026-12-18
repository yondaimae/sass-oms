// K9 — ข้อความชั่วคราว (Norm แทนได้ทีเดียวใน task N13) ห้ามใช้คำว่า "ปลอดภัย 100%"
// ดู docs/keen/k9-onboarding-skip-payment-plan.md
export const contentPaymentSetup = {
    paymentSetupSkipButton: 'ข้ามไปก่อน ใส่ทีหลังได้',
    // ตัดท่อน "ต้องใส่ก่อนส่งบิลให้ผู้เช่าครั้งแรก" ออกจาก brief — owner decision 2026-12-08 ไม่บล็อกการส่งบิลแล้ว
    paymentSetupExplanation: 'ใช้แสดงบนบิล ให้ผู้เช่าโอนเข้าบัญชีของคุณโดยตรง · เราไม่ได้ดึงเงินจากบัญชีนี้',
    // K9-2 — ผู้เช่าเห็น: ห้ามมีคำเรื่อง "ตั้งค่า/ใส่ช่องทาง" (owner decision 2)
    paymentSetupPayOwnerTitle: 'ชำระเงินกับผู้ดูแลหอโดยตรง',
    paymentSetupPayOwnerPhone: 'โทร {{phone}}',
    // K9-2 — เจ้าของเห็นเท่านั้น (owner decision 3)
    paymentSetupOwnerPlaceholder: 'ยังไม่ได้ใส่ช่องทางชำระเงิน · ใส่แล้ว QR พร้อมเพย์จะแสดงตรงนี้',
    paymentSetupOwnerPlaceholderLink: 'ใส่ช่องทางชำระเงิน',
    // K9-3 — เจ้าของเห็นเท่านั้น: หน้าออกบิล + กล่องยืนยัน "เผยแพร่ทั้งหมด" (owner decision 4)
    paymentSetupNoPaymentWarning: 'ยังไม่ได้ใส่ช่องทางชำระเงิน — ใบแจ้งหนี้จะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง',
    // K9-3 — แถบบนแดชบอร์ด (owner decision 5) — ตัดท่อน "ต้องใส่ก่อนส่งบิลให้ผู้เช่า" ของ brief ออก (ไม่บล็อกการส่งบิลแล้ว decision 1)
    paymentSetupBannerTitle: 'ยังไม่ได้ใส่ข้อมูลรับเงิน',
    paymentSetupBannerMessage: 'ใส่แล้วบิลจะแสดงบัญชีหรือ QR พร้อมเพย์ให้ผู้เช่าโอนได้',
    paymentSetupBannerButton: 'ใส่ข้อมูลรับเงิน',
}
