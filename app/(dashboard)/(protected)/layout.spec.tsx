// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import ProtectedLayout from './layout';

// redirect() ของจริงโยน error เสมอ (หยุด render ต่อ) — mock ต้องทำแบบเดียวกัน ไม่งั้นโค้ดจะไหลต่อไปเรียก
// onboardingChecklistReadAction() ทั้งที่ของจริงจะไม่มีทางถึงบรรทัดนั้น
vi.mock('next/navigation', () => ({
    redirect: vi.fn((url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
    }),
}));
vi.mock('@/server/billing/infrastructure/actions/onboardingChecklistRead.action', () => ({
    onboardingChecklistReadAction: vi.fn(),
}));
vi.mock('@/server/platformAdmin/infrastructure/actions/platformAdminStatus.action', () => ({
    platformAdminStatusAction: vi.fn(),
}));

import {redirect} from 'next/navigation';
import {onboardingChecklistReadAction} from '@/server/billing/infrastructure/actions/onboardingChecklistRead.action';
import {platformAdminStatusAction} from '@/server/platformAdmin/infrastructure/actions/platformAdminStatus.action';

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

describe('ProtectedLayout', () => {
    beforeEach(() => {
        // resetAllMocks (ไม่ใช่ clearAllMocks) — clearAllMocks ไม่ล้างคิว mockResolvedValueOnce ที่ค้างจากเทสต์ก่อนหน้า
        // ทำให้ค่าที่ตั้งไว้ในเทสต์หนึ่งรั่วไปเทสต์ถัดไปได้
        vi.resetAllMocks();
        vi.mocked(redirect).mockImplementation((url: string) => {
            throw new Error(`NEXT_REDIRECT:${url}`);
        });
        vi.mocked(platformAdminStatusAction).mockResolvedValue({isPlatformAdmin: false});
        vi.mocked(onboardingChecklistReadAction).mockResolvedValue(completeChecklist as never);
    });

    // ย้ายมาจาก app/(dashboard)/(protected)/page.tsx — layout ครอบทุก route ใน (protected) (ไม่ใช่แค่หน้าแรก) จึงกันการ
    // "แว้บ" เห็นแดชบอร์ดหอพักก่อน redirect ได้ (ตอนอยู่ที่ page.tsx เฉพาะ "/" ต้องรอ query ข้อมูลหอพักก่อนถึงจะ evaluate)
    it('Rule Z: redirects a platform admin to /admin/plan-purchases even when the checklist is complete', async () => {
        vi.mocked(platformAdminStatusAction).mockResolvedValueOnce({isPlatformAdmin: true});

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/admin/plan-purchases');

        expect(onboardingChecklistReadAction).not.toHaveBeenCalled();
    });

    it('Rule Z: redirects a platform admin to /admin/plan-purchases instead of forcing first-time setup, without even reading the checklist', async () => {
        vi.mocked(platformAdminStatusAction).mockResolvedValueOnce({isPlatformAdmin: true});
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasRoom: false});

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/admin/plan-purchases');

        expect(onboardingChecklistReadAction).not.toHaveBeenCalled();
    });

    it('redirects to /settings when the onboarding checklist is incomplete', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasRoom: false});

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/settings');
    });

    it('does not redirect when the checklist is complete', async () => {
        await ProtectedLayout({children: null});

        expect(redirect).not.toHaveBeenCalled();
    });

    it('fails open (does not redirect) when the checklist read errors', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({
            success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom',
        });

        await ProtectedLayout({children: null});

        expect(redirect).not.toHaveBeenCalled();
    });

    it('still forces a regular user with an incomplete checklist into /settings when the admin lookup fails', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasRoom: false});
        vi.mocked(platformAdminStatusAction).mockResolvedValueOnce({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/settings');
    });
});
