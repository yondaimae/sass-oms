export const pdpaKeyError = {
    pdpaVersionAlreadyUse: 'error.pdpa.versionAlreadyUse',
    pdpaVersionAlreadyExist: 'error.pdpa.versionAlreadyExist',
    pdpaVersionNotFound: 'error.pdpa.versionNotFound',
    pdpaCannotDelete: 'error.pdpa.cannotDelete',
    pdpaCannotUpdate: 'error.pdpa.cannotUpdate',
} as const
export type PdpaKeyError =
    (typeof pdpaKeyError)[keyof typeof pdpaKeyError];
