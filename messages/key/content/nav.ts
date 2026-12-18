export const contentNavKey = {
    myAccount: 'content.nav.myAccount',
    profileSettings: 'content.nav.profileSettings',
    teamMembers: 'content.nav.teamMembers',
    billing: 'content.nav.billing',
    logOut: 'content.nav.logOut',
    viewNotifications: 'content.nav.viewNotifications',
    userAvatarAlt: 'content.nav.userAvatarAlt',
} as const
export type ContentNavKey =
    (typeof contentNavKey)[keyof typeof contentNavKey];
