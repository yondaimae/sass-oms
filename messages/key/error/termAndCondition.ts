export const termAndConditionKeyError = {
    termAndConditionVersionAlreadyUse: 'error.termAndCondition.versionAlreadyUse',
    termAndConditionVersionAlreadyExist: 'error.termAndCondition.versionAlreadyExist',
    termAndConditionNotFound: 'error.termAndCondition.notFound',
    termAndConditionCannotDelete: 'error.termAndCondition.cannotDelete',
    termAndConditionCannotUpdate: 'error.termAndCondition.cannotUpdate',
} as const
export type TermAndConditionKeyError =
    (typeof termAndConditionKeyError)[keyof typeof termAndConditionKeyError];
