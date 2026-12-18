// K17 — สถานะว่างของหน้าช่องทางชำระเงิน (Norm แก้ได้) — ห้ามมีคำว่าต้องใส่ก่อนส่งบิล (K9 owner decision 1: ไม่บล็อกการส่งบิล)
// ดู docs/feature/settings/k17-payment-methods-mobile.md
export const contentPaymentMethodPage = {
    paymentMethodEmptyTitle: 'ยังไม่มีช่องทางรับเงิน',
    paymentMethodEmptyMessage: 'ใส่บัญชีธนาคารหรือพร้อมเพย์ของหอ แล้วบิลที่ส่งให้ผู้เช่าจะแสดงเลขบัญชีหรือ QR ให้โอนเข้าบัญชีคุณได้เลย',
    paymentMethodEmptyNote: 'ยังไม่ใส่ก็ส่งบิลได้ตามปกติ — บิลจะให้ผู้เช่าชำระกับผู้ดูแลหอโดยตรง',
    paymentMethodEmptyAddButton: 'เพิ่มช่องทางชำระเงิน',
}
