export const userSuccessKey = {
    sendEmailForgotPassword: "success.user.sendEmailForgotPassword",
    resetPassword: "success.user.resetPassword",
} as const
export type UserSuccessKey =
    (typeof userSuccessKey)[keyof typeof userSuccessKey];

