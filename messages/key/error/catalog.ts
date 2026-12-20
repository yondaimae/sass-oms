// B2 — สินค้า (แป้ง) + ตัวเลือก (ไส้) — docs/feature/bakery/B2-products-attributes.md
export const catalogKeyError = {
    productNotFound: 'error.catalog.productNotFound',
    productNameExist: 'error.catalog.productNameExist',
    productAttributeNotFound: 'error.catalog.productAttributeNotFound',
    productAttributeNameExist: 'error.catalog.productAttributeNameExist',
    // B3 — แพ็ก + สูตร
    packTypeNotFound: 'error.catalog.packTypeNotFound',
    packTypeNameExist: 'error.catalog.packTypeNameExist',
    presetNotFound: 'error.catalog.presetNotFound',
    presetNameExist: 'error.catalog.presetNameExist',
    presetPackTypeUnavailable: 'error.catalog.presetPackTypeUnavailable',
    presetItemUnavailable: 'error.catalog.presetItemUnavailable',
    presetAttributeRequired: 'error.catalog.presetAttributeRequired',
    presetDuplicateItem: 'error.catalog.presetDuplicateItem',
    presetBallCountMismatch: 'error.catalog.presetBallCountMismatch',
} as const

export type CatalogKeyError = (typeof catalogKeyError)[keyof typeof catalogKeyError];
