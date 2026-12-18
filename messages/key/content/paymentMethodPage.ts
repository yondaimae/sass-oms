// K17 — ข้อความใหม่ของหน้า /settings/payment-methods รวมไว้ที่เดียว (Norm แก้ได้ทีเดียว)
// ดู docs/feature/settings/k17-payment-methods-mobile.md
export const contentPaymentMethodPageKey = {
    paymentMethodEmptyTitle: 'content.paymentMethodPage.paymentMethodEmptyTitle',
    paymentMethodEmptyMessage: 'content.paymentMethodPage.paymentMethodEmptyMessage',
    paymentMethodEmptyNote: 'content.paymentMethodPage.paymentMethodEmptyNote',
    paymentMethodEmptyAddButton: 'content.paymentMethodPage.paymentMethodEmptyAddButton',
} as const
export type ContentPaymentMethodPageKey =
    (typeof contentPaymentMethodPageKey)[keyof typeof contentPaymentMethodPageKey];
