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
vi.mock('@/server/users/infrastructure/actions/permissionList.action', () => ({
    permissionListAction: vi.fn(),
}));

import {redirect} from 'next/navigation';
import {onboardingChecklistReadAction} from '@/server/billing/infrastructure/actions/onboardingChecklistRead.action';
import {platformAdminStatusAction} from '@/server/platformAdmin/infrastructure/actions/platformAdminStatus.action';
import {permissionListAction} from '@/server/users/infrastructure/actions/permissionList.action';

const completeChecklist = {
    hasWorkSpaceProfile: true,
    hasProduct: true,
    hasPackType: true,
    hasPaymentMethod: true,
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
        vi.mocked(permissionListAction).mockResolvedValue(['view_setting']);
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
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasWorkSpaceProfile: false});

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/admin/plan-purchases');

        expect(onboardingChecklistReadAction).not.toHaveBeenCalled();
    });

    // B1 Rule D — ข้อมูลร้านยังไม่ครบ → หน้าที่ role เปิดได้จริง (settingsHomeFor) ไม่ใช่ /settings ที่พา OPERATOR ไป access-denied
    it('Rule D (B1): OWNER ในร้านที่ข้อมูลยังไม่ครบ ไปหน้าข้อมูลร้าน', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasWorkSpaceProfile: false});

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/settings/information');
    });

    it('Rule D (B1): OPERATOR ในร้านที่ข้อมูลยังไม่ครบ ไปหน้าโปรไฟล์ ไม่ใช่ access-denied', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasWorkSpaceProfile: false});
        vi.mocked(permissionListAction).mockResolvedValueOnce(['change_profile']);

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/settings/profile');
    });

    it('Rule D (B1): อ่าน permission พัง → หน้าโปรไฟล์ (เปิดได้ทุก role)', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasWorkSpaceProfile: false});
        vi.mocked(permissionListAction).mockResolvedValueOnce({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/settings/profile');
    });

    // B2 — มีหน้าบังคับมากกว่า 1 แล้ว: OWNER ไปหน้าบังคับแรกที่ยังไม่ครบ (docs/crumb/B1-RESULT.md ส่งต่อ B2/B3)
    it('Rule E (B2): OWNER ที่กรอกข้อมูลร้านแล้วแต่ยังไม่มีแป้งที่เปิดอยู่ ไปหน้าสินค้าและตัวเลือก', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasProduct: false});
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_setting', 'view_product']);

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/settings/products');
    });

    it('Rule E (B2): OPERATOR ในร้านที่ยังไม่มีแป้ง ไปหน้าโปรไฟล์ ไม่ใช่หน้าสินค้า (access-denied)', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasProduct: false});
        vi.mocked(permissionListAction).mockResolvedValueOnce(['change_profile']);

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/settings/profile');
    });

    it('does not read permissions when the checklist is complete (no extra query per request)', async () => {
        await ProtectedLayout({children: null});

        expect(permissionListAction).not.toHaveBeenCalled();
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

    it('still forces a regular user with an incomplete checklist into setup when the admin lookup fails', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasWorkSpaceProfile: false});
        vi.mocked(platformAdminStatusAction).mockResolvedValueOnce({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});

        await expect(ProtectedLayout({children: null})).rejects.toThrow('NEXT_REDIRECT:/settings/information');
    });
});
