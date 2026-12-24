// B4 — ออเดอร์ (docs/feature/bakery/B4-order-entry.md)
export const orderKeyError = {
    orderNotFound: 'error.order.orderNotFound',
    orderNotEditable: 'error.order.orderNotEditable',
    orderNotCompletable: 'error.order.orderNotCompletable',
    orderNotReopenable: 'error.order.orderNotReopenable',
    orderNotDeletable: 'error.order.orderNotDeletable',
    orderItemUnavailable: 'error.order.orderItemUnavailable',
    orderAttributeRequired: 'error.order.orderAttributeRequired',
    orderPackTypeUnavailable: 'error.order.orderPackTypeUnavailable',
    orderPresetUnavailable: 'error.order.orderPresetUnavailable',
    // B8 — ช่วงวันส่งของการคำนวณยอดผิด
    productionRangeInvalid: 'error.order.productionRangeInvalid',
} as const

export type OrderKeyError = (typeof orderKeyError)[keyof typeof orderKeyError];
