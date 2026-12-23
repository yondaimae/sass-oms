// B5 — ข้อความของหน้า /production (แท็บ "ทำ") — docs/feature/bakery/B5-production-tab.md
export const contentProductionPageKey = {
    productionTitle: 'content.productionPage.productionTitle',
    productionDescription: 'content.productionPage.productionDescription',
    productionDate: 'content.productionPage.productionDate',
    productionPrevDay: 'content.productionPage.productionPrevDay',
    productionNextDay: 'content.productionPage.productionNextDay',
    productionToday: 'content.productionPage.productionToday',
    productionTodayBadge: 'content.productionPage.productionTodayBadge',
    productionProductTotal: 'content.productionPage.productionProductTotal',
    productionNoAttribute: 'content.productionPage.productionNoAttribute',
    productionBalls: 'content.productionPage.productionBalls',
    productionDayTotal: 'content.productionPage.productionDayTotal',
    productionEmptyToday: 'content.productionPage.productionEmptyToday',
    productionEmptyDay: 'content.productionPage.productionEmptyDay',
    productionOverdueTitle: 'content.productionPage.productionOverdueTitle',
    productionOverdueMessage: 'content.productionPage.productionOverdueMessage',
    productionLoadError: 'content.productionPage.productionLoadError',
    productionRetry: 'content.productionPage.productionRetry',
} as const

export type ContentProductionPageKey = typeof contentProductionPageKey[keyof typeof contentProductionPageKey];
