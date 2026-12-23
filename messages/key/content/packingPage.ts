// B6 — ข้อความของหน้า /packing (แท็บ "แพ็ก") — docs/feature/bakery/B6-packing-tab.md
export const contentPackingPageKey = {
    packingTitle: 'content.packingPage.packingTitle',
    packingDescription: 'content.packingPage.packingDescription',
    packingEmpty: 'content.packingPage.packingEmpty',
    packingDueDate: 'content.packingPage.packingDueDate',
    packingOverdue: 'content.packingPage.packingOverdue',
    packingPresetSection: 'content.packingPage.packingPresetSection',
    packingSingleSection: 'content.packingPage.packingSingleSection',
    packingPackSection: 'content.packingPage.packingPackSection',
    packingSummaryBalls: 'content.packingPage.packingSummaryBalls',
    packingSummaryTotal: 'content.packingPage.packingSummaryTotal',
    packingDone: 'content.packingPage.packingDone',
    packingDoneTitle: 'content.packingPage.packingDoneTitle',
    packingDoneMessage: 'content.packingPage.packingDoneMessage',
    packingDoneConfirm: 'content.packingPage.packingDoneConfirm',
    packingDoneToast: 'content.packingPage.packingDoneToast',
    packingLoadError: 'content.packingPage.packingLoadError',
    packingRetry: 'content.packingPage.packingRetry',
} as const

export type ContentPackingPageKey = typeof contentPackingPageKey[keyof typeof contentPackingPageKey];
