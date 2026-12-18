export const emailKeyError = {
    invalidEmailAddress: 'error.email.invalid',
} as const
export type EmailKeyError =
    (typeof emailKeyError)[keyof typeof emailKeyError];
