export const userKeyError = {
    emailNotVerified: 'error.users.emailNotVerified',
    userNotFound: 'error.users.userNotFound',
    userCreateError: 'error.users.userCreateError',
    createProfile: 'error.users.createProfile',
    profileUpdateError: 'error.users.profileUpdateError',
    limitExceeded: 'error.users.limitExceeded',
    planExpired: 'error.users.planExpired',
    lastOwner: 'error.users.lastOwner',
    cannotRemoveSelf: 'error.users.cannotRemoveSelf',
    membershipNotFound: 'error.users.membershipNotFound',
    accountProvision: 'error.users.accountProvision',
    avatarInvalid: 'error.users.avatarInvalid',
    alreadyInWorkspace: 'error.users.alreadyInWorkspace',
} as const
export type UserKeyError =
    (typeof userKeyError)[keyof typeof userKeyError];
