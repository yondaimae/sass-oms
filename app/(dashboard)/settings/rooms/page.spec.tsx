import {describe, it, expect, vi, beforeEach} from 'vitest';

// APP-20 — วิซาร์ดสร้างหลายห้องเปิดได้เฉพาะหอที่ยังไม่มีห้อง (docs/feature/launch/phase1-sales-launch.md § 5)
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({redirect: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/onboardingChecklistRead.action', () => ({
    onboardingChecklistReadAction: vi.fn(),
}));
vi.mock('./settings-rooms-page-client', () => ({SettingsRoomsPageClient: () => null}));

import {redirect} from 'next/navigation';
import {onboardingChecklistReadAction} from '@/server/billing/infrastructure/actions/onboardingChecklistRead.action';
import SettingsRoomsPage from './page';
import {SettingsRoomsPageClient} from './settings-rooms-page-client';

const checklist = (hasRoom: boolean) => ({
    hasWorkSpaceProfile: true, hasPaymentMethod: true, hasCommonExpense: true,
    hasUtilitySetting: true, hasBillingConfig: true, hasRoom,
    paymentSetupSkipped: false, hasActivePaymentMethod: true,
});

describe('SettingsRoomsPage', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule A: redirects to /rooms when the workspace already has rooms', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(checklist(true));

        await SettingsRoomsPage();

        expect(redirect).toHaveBeenCalledWith('/rooms');
    });

    it('Rule B: renders the batch wizard for a workspace without rooms', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(checklist(false));

        const element = await SettingsRoomsPage();

        expect(redirect).not.toHaveBeenCalled();
        expect(element.type).toBe(SettingsRoomsPageClient);
    });

    it('fails open to the wizard when the checklist cannot be read (the server action still guards)', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'x'});

        const element = await SettingsRoomsPage();

        expect(redirect).not.toHaveBeenCalled();
        expect(element.type).toBe(SettingsRoomsPageClient);
    });
});
