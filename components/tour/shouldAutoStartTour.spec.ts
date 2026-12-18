import {describe, it, expect} from 'vitest';
import {shouldAutoStartTour} from './shouldAutoStartTour';

describe('shouldAutoStartTour', () => {
    it('does not auto-start while the first-time setup wizard has not been completed yet', () => {
        expect(shouldAutoStartTour({
            setupCompletedAt: null,
            tourCompletedAt: null,
            isTourActive: false,
        })).toBe(false);
    });

    it('does not auto-start when the tour was already completed before', () => {
        expect(shouldAutoStartTour({
            setupCompletedAt: new Date('2026-01-01'),
            tourCompletedAt: new Date('2026-01-02'),
            isTourActive: false,
        })).toBe(false);
    });

    it('does not auto-start when a tour is already active (avoid double-start)', () => {
        expect(shouldAutoStartTour({
            setupCompletedAt: new Date('2026-01-01'),
            tourCompletedAt: null,
            isTourActive: true,
        })).toBe(false);
    });

    it('auto-starts once setup is completed and the tour has never been completed', () => {
        expect(shouldAutoStartTour({
            setupCompletedAt: new Date('2026-01-01'),
            tourCompletedAt: null,
            isTourActive: false,
        })).toBe(true);
    });
});
