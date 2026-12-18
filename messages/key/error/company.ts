export const companyKeyError = {
    companyNotFound: 'error.company.companyNotFound',
} as const
export type CompanyKeyError =
    (typeof companyKeyError)[keyof typeof companyKeyError];
