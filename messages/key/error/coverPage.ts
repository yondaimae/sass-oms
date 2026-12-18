export const coverPageKeyError = {
    coverPageNotFound: 'error.coverPage.notFound',
} as const
export type CoverPageKeyError =
    (typeof coverPageKeyError)[keyof typeof coverPageKeyError];
