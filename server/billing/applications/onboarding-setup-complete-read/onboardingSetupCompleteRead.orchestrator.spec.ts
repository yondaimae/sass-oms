import {describe, it, expect, vi} from 'vitest';
import {OnboardingSetupCompleteReadOrchestrator} from './onboardingSetupCompleteRead.orchestrator';

describe('OnboardingSetupCompleteReadOrchestrator', () => {
    it('BR-40: answers whether the workspace finished first-time setup (for meter, via the billing Public Service)', async () => {
        const guard = {isComplete: vi.fn().mockResolvedValue(false)};
        expect(await new OnboardingSetupCompleteReadOrchestrator(guard).execute('ws-1')).toBe(false);
        expect(guard.isComplete).toHaveBeenCalledWith('ws-1');
    });
});
