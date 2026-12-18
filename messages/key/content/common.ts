export const contentCommonKey = {
    pleaseContactAdmin: 'content.common.pleaseContactAdmin',
} as const
export type ContentCommonKey =
    (typeof contentCommonKey)[keyof typeof contentCommonKey];
