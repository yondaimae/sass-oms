export const contentEmailKey = {
    contactUs: 'content.email.contactUs',
} as const
export type ContentEmailKey =
    (typeof contentEmailKey)[keyof typeof contentEmailKey];
