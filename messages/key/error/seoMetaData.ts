export const seoMetaDataKeyError = {
    invalidSlug: 'error.seoMetaData.invalidSlug',
} as const
export type SeoMetaDataKeyError =
    (typeof seoMetaDataKeyError)[keyof typeof seoMetaDataKeyError];
