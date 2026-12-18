export const errorCommonKey = {
    notFound: 'error.common.notFound',
    deleteNotSelect: 'error.common.deleteNotSelect',
    cannotSave: 'error.common.cannotSave',
    cannotDelete: 'error.common.cannotDelete',
    fetchData: 'error.common.fetchData',
    common: 'error.common.common',
    piiEncryptionKeyMissing: 'error.common.piiEncryptionKeyMissing',
    piiEncryptionKeyInvalid: 'error.common.piiEncryptionKeyInvalid',
    piiCiphertextInvalid: 'error.common.piiCiphertextInvalid',
    piiEncryptionKeyUnknown: 'error.common.piiEncryptionKeyUnknown',
    piiDecryptionFailed: 'error.common.piiDecryptionFailed',
} as const
export type CommonErrorKey =
    (typeof errorCommonKey)[keyof typeof errorCommonKey];
