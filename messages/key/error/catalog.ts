// B2 — สินค้า (แป้ง) + ตัวเลือก (ไส้) — docs/feature/bakery/B2-products-attributes.md
export const catalogKeyError = {
    productNotFound: 'error.catalog.productNotFound',
    productNameExist: 'error.catalog.productNameExist',
    productAttributeNotFound: 'error.catalog.productAttributeNotFound',
    productAttributeNameExist: 'error.catalog.productAttributeNameExist',
} as const

export type CatalogKeyError = (typeof catalogKeyError)[keyof typeof catalogKeyError];
