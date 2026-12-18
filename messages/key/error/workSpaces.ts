export const workSpacesKeyError = {
    create: 'error.workSpace.create',
    notFound: 'error.workSpace.notFound',
    profileUpdate: 'error.workSpace.profileUpdate',
    setupComplete: 'error.workSpace.setupComplete',
    limitExceeded: 'error.workSpace.limitExceeded',
    planExpired: 'error.workSpace.planExpired',
    cannotDeleteActive: 'error.workSpace.cannotDeleteActive',
    logoInvalid: 'error.workSpace.logoInvalid',
} as const
export type WorkSpaceKeyError =
    (typeof workSpacesKeyError)[keyof typeof workSpacesKeyError];
