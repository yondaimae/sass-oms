export interface ShouldAutoStartTourInput {
    setupCompletedAt: Date | null
    tourCompletedAt: Date | null
    isTourActive: boolean
}

export function shouldAutoStartTour({setupCompletedAt, tourCompletedAt, isTourActive}: ShouldAutoStartTourInput): boolean {
    if (isTourActive) return false
    if (setupCompletedAt === null) return false
    if (tourCompletedAt !== null) return false
    return true
}
