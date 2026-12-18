export const authSuccessKey = {
    resetPasswordFromEmail: 'success.auth.resetPasswordFromEmail',
    verifyEmail: 'success.auth.verifyEmail',
    verificationEmailResent: 'success.auth.verificationEmailResent',
} as const
export type AuthSuccessKey =
    (typeof authSuccessKey)[keyof typeof authSuccessKey];
