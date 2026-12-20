// B3 — ข้อความของหน้า /settings/pack-types (แพ็ก) — docs/feature/bakery/B3-pack-types-presets.md
export const contentPackTypePageKey = {
    packTypePageTitle: 'content.packTypePage.packTypePageTitle',
    packTypePageDescription: 'content.packTypePage.packTypePageDescription',
    packTypePageAdd: 'content.packTypePage.packTypePageAdd',
    packTypePageAddTitle: 'content.packTypePage.packTypePageAddTitle',
    packTypePageEditTitle: 'content.packTypePage.packTypePageEditTitle',
    packTypePageName: 'content.packTypePage.packTypePageName',
    packTypePageNamePlaceholder: 'content.packTypePage.packTypePageNamePlaceholder',
    packTypePageBallCount: 'content.packTypePage.packTypePageBallCount',
    packTypePageBallCountPlaceholder: 'content.packTypePage.packTypePageBallCountPlaceholder',
    packTypePageBallUnit: 'content.packTypePage.packTypePageBallUnit',
    packTypePageEmptyTitle: 'content.packTypePage.packTypePageEmptyTitle',
    packTypePageEmptyMessage: 'content.packTypePage.packTypePageEmptyMessage',
    packTypePageActive: 'content.packTypePage.packTypePageActive',
    packTypePageInactive: 'content.packTypePage.packTypePageInactive',
    packTypePageEdit: 'content.packTypePage.packTypePageEdit',
    packTypePageDeleteTitle: 'content.packTypePage.packTypePageDeleteTitle',
    packTypePageDeleteMessage: 'content.packTypePage.packTypePageDeleteMessage',
    packTypePageChangeHint: 'content.packTypePage.packTypePageChangeHint',
    packTypePageLoadError: 'content.packTypePage.packTypePageLoadError',
} as const
export type ContentPackTypePageKey = (typeof contentPackTypePageKey)[keyof typeof contentPackTypePageKey];
