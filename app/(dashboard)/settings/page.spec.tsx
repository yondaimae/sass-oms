// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import SettingsPage from './page';

vi.mock('next/navigation', () => ({redirect: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/onboardingChecklistRead.action', () => ({
    onboardingChecklistReadAction: vi.fn(),
}));

import {redirect} from 'next/navigation';
import {onboardingChecklistReadAction} from '@/server/billing/infrastructure/actions/onboardingChecklistRead.action';

const completeChecklist = {
    hasWorkSpaceProfile: true,
    hasPaymentMethod: true,
    hasCommonExpense: true,
    hasUtilitySetting: true,
    hasBillingConfig: true,
    hasRoom: true,
    paymentSetupSkipped: false,
    hasActivePaymentMethod: true,
};

describe('SettingsPage', () => {
    beforeEach(() => vi.clearAllMocks());

    it('redirects to /settings/profile when the checklist is complete', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(completeChecklist);
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/profile');
    });

    it('redirects to /settings/information first when the workspace profile is incomplete', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({
            ...completeChecklist, hasWorkSpaceProfile: false, hasCommonExpense: false,
        });
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/information');
    });

    it('redirects to the first incomplete required page, in priority order', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({
            ...completeChecklist, hasCommonExpense: false, hasBillingConfig: false,
        });
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/common-expenses');
    });

    it('redirects to /settings/rooms when only rooms are missing', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasRoom: false});
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/rooms');
    });

    it('redirects to /settings/profile (fail-open) when the checklist read errors', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({
            success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom',
        });
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/profile');
    });
});
