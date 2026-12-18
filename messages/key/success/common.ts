export const commonSuccessKey = {
    save: "success.common.save",
    delete: "success.common.delete",
    sendEmailForgotPassword: "success.common.sendEmailForgotPassword",
    resetPassword: "success.common.resetPassword",
    signIn: "success.common.signIn",
} as const
export type CommonSuccessKey =
    (typeof commonSuccessKey)[keyof typeof commonSuccessKey];
