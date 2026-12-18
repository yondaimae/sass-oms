export const tokenKeyError = {
    generateTokenError: 'error.token.generateTokenError',
    invalidTokenError: 'error.token.invalidTokenError',
    tokenAlreadyUseError: 'error.token.tokenAlreadyUseError',
} as const
export type TokenKeyError =
    (typeof tokenKeyError)[keyof typeof tokenKeyError];
