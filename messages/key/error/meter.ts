export const meterKeyError = {
    cutOffDayNotReached: 'error.meter.cutOffDayNotReached',
    billingCycleLocked: 'error.meter.billingCycleLocked',
    currReadingLessThanPrevious: 'error.meter.currReadingLessThanPrevious',
    notFound: 'error.meter.notFound',
    alreadyExist: 'error.meter.alreadyExist',
    setupIncomplete: 'error.meter.setupIncomplete',
    utilityRateNotConfigured: 'error.meter.utilityRateNotConfigured',
    mixedCycle: 'error.meter.mixedCycle',
    roomNotFound: 'error.meter.roomNotFound',
    prevReadingMismatch: 'error.meter.prevReadingMismatch',
    prevReadingLocked: 'error.meter.prevReadingLocked',
    laterMonthBilled: 'error.meter.laterMonthBilled',
    nextReadingBelow: 'error.meter.nextReadingBelow',
} as const

export type MeterKeyError = (typeof meterKeyError)[keyof typeof meterKeyError];
