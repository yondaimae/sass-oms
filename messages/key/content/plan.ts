export const contentPlanKey = {
    planLimitRooms: 'content.plan.planLimitRooms',
    planLimitRoomsUnlimited: 'content.plan.planLimitRoomsUnlimited',
    planLimitWorkspaces: 'content.plan.planLimitWorkspaces',
    planLimitWorkspacesUnlimited: 'content.plan.planLimitWorkspacesUnlimited',
    planLimitUsers: 'content.plan.planLimitUsers',
    planLimitUsersUnlimited: 'content.plan.planLimitUsersUnlimited',
    planAllFeatures: 'content.plan.planAllFeatures',
} as const
export type ContentPlanKey =
    (typeof contentPlanKey)[keyof typeof contentPlanKey];
