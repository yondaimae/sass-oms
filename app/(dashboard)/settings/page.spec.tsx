// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import SettingsPage from './page';

vi.mock('next/navigation', () => ({redirect: vi.fn()}));
vi.mock('@/server/billing/infrastructure/actions/onboardingChecklistRead.action', () => ({
    onboardingChecklistReadAction: vi.fn(),
}));
vi.mock('@/server/users/infrastructure/actions/permissionList.action', () => ({
    permissionListAction: vi.fn(),
}));

import {redirect} from 'next/navigation';
import {onboardingChecklistReadAction} from '@/server/billing/infrastructure/actions/onboardingChecklistRead.action';
import {permissionListAction} from '@/server/users/infrastructure/actions/permissionList.action';

// S2a — ร้านขนม: หน้าที่บังคับมีแค่ข้อมูลร้าน (docs/feature/bakery/S2a-remove-dorm-business-code.md)
const completeChecklist = {
    hasWorkSpaceProfile: true,
    hasPaymentMethod: false,
    hasActivePaymentMethod: false,
};

const serverError = {success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'};

describe('SettingsPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(permissionListAction).mockResolvedValue(['view_setting']);
    });

    it('Rule B: /settings ของร้านที่ยังไม่มีข้อมูลร้าน → /settings/information', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasWorkSpaceProfile: false});
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/information');
    });

    it('Rule B: ร้านครบแล้วเข้า /settings → /settings/information', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(completeChecklist);
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/information');
    });

    it('Rule B: ไม่มีช่องทางชำระไม่ถูกพาไปหน้าช่องทางชำระ และไม่ถูกพาไปหน้าของหอ', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(completeChecklist);
        await SettingsPage();
        expect(redirect).toHaveBeenCalledTimes(1);
        expect(redirect).not.toHaveBeenCalledWith('/settings/payment-methods');
        for (const dormPage of ['/settings/common-expenses', '/settings/utility-rates', '/settings/billing-config', '/settings/rooms']) {
            expect(redirect).not.toHaveBeenCalledWith(dormPage);
        }
    });

    it('Rule B: checklist อ่านพัง (fail-open) → /settings/information', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(serverError);
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/information');
    });

    // M1 — ร้านครบแล้ว: ไปหน้าที่ role เปิดได้จริง (permission อ่านสดจาก DB ทุกครั้ง ผ่าน permissionListAction — ไม่มี cache)
    it('Rule B (M1): ร้านครบแล้ว role ไม่มี view_setting → /settings/profile ไม่ใช่หน้าที่จะถูกปฏิเสธ', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(completeChecklist);
        vi.mocked(permissionListAction).mockResolvedValueOnce(['view_user']);
        await SettingsPage();
        expect(redirect).toHaveBeenCalledTimes(1);
        expect(redirect).toHaveBeenCalledWith('/settings/profile');
    });

    it('Rule B (M1): อ่าน permission พัง → /settings/profile (หน้าที่ไม่ต้องใช้ permission)', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(completeChecklist);
        vi.mocked(permissionListAction).mockResolvedValueOnce(serverError);
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/profile');
    });

    it('Rule B (M1): checklist อ่านพัง + role ไม่มี view_setting → /settings/profile', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce(serverError);
        vi.mocked(permissionListAction).mockResolvedValueOnce([]);
        await SettingsPage();
        expect(redirect).toHaveBeenCalledWith('/settings/profile');
    });

    // B1 Rule D — /settings ข้ามหน้าบังคับที่ role เปิดไม่ได้ (เดิม OPERATOR ถูกพาไป /settings/information → access-denied)
    it('Rule D (B1): /settings ไม่ส่ง OPERATOR ไปหน้าบังคับที่ไม่มีสิทธิ์เปิด', async () => {
        vi.mocked(onboardingChecklistReadAction).mockResolvedValueOnce({...completeChecklist, hasWorkSpaceProfile: false});
        vi.mocked(permissionListAction).mockResolvedValueOnce(['change_profile']);
        await SettingsPage();
        expect(redirect).toHaveBeenCalledTimes(1);
        expect(redirect).toHaveBeenCalledWith('/settings/profile');
    });
});
