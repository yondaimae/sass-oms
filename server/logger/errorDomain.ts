export const ErrorDomain = {
    AUTH: 'auth',
    USER: 'user',
    ROOMS: 'rooms',
    BILLING: 'billing',
    SETTINGS: 'settings',
    METER: 'meter',
    STORAGE: 'storage',
    WORKSPACE: 'workspace',
    TENANT: 'tenant',
    PLATFORM_ADMIN: 'platformAdmin',
    NOTIFICATION: 'notification',
    LOGGER: 'logger',
    CATALOG: 'catalog',
    ORDER: 'order',
} as const;

export type ErrorDomainType = typeof ErrorDomain[keyof typeof ErrorDomain];
