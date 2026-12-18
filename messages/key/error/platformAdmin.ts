export const platformAdminKeyError = {
    platformAdminForbidden: 'error.platformAdmin.forbidden',
} as const
export type PlatformAdminKeyError =
    (typeof platformAdminKeyError)[keyof typeof platformAdminKeyError];
