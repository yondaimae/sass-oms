export const roleKeyError = {
    cannotAssignUserToRole: 'error.role.cannotAssignUserToRole'
}
export type RoleKeyError =
    (typeof roleKeyError)[keyof typeof roleKeyError];
