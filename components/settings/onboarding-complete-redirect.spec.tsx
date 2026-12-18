// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render} from '@testing-library/react';
import {toast} from 'sonner';
import {OnboardingCompleteRedirect} from './onboarding-complete-redirect';

const replace = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({replace})}));
vi.mock('sonner', () => ({toast: {success: vi.fn()}}));

// Rule A — ไป Dashboard เฉพาะตอนตั้งค่าเพิ่งครบ (docs/fix/billing/billing-report-and-setup-ux.md)
describe('OnboardingCompleteRedirect', () => {
    beforeEach(() => vi.clearAllMocks());

    it('redirects to the dashboard when setup turns complete', () => {
        const {rerender} = render(<OnboardingCompleteRedirect isSetupComplete={false}/>);
        rerender(<OnboardingCompleteRedirect isSetupComplete={true}/>);

        expect(replace).toHaveBeenCalledWith('/');
        expect(toast.success).toHaveBeenCalledTimes(1);
    });

    it('does not redirect when setup was already complete on load', () => {
        const {rerender} = render(<OnboardingCompleteRedirect isSetupComplete={true}/>);
        rerender(<OnboardingCompleteRedirect isSetupComplete={true}/>);

        expect(replace).not.toHaveBeenCalled();
        expect(toast.success).not.toHaveBeenCalled();
    });

    it('does not redirect while setup is still incomplete', () => {
        const {rerender} = render(<OnboardingCompleteRedirect isSetupComplete={false}/>);
        rerender(<OnboardingCompleteRedirect isSetupComplete={false}/>);

        expect(replace).not.toHaveBeenCalled();
    });
});
