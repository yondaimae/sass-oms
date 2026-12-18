export const storageKeyError = {
    upload: 'error.storage.upload',
    delete: 'error.storage.delete',
    accessDenied: 'error.storage.accessDenied',
    fileTypeNotAllowed: 'error.storage.fileTypeNotAllowed',
    fileTooLarge: 'error.storage.fileTooLarge',
    uploadRateLimited: 'error.storage.uploadRateLimited',
} as const

export type StorageKeyError = (typeof storageKeyError)[keyof typeof storageKeyError];
