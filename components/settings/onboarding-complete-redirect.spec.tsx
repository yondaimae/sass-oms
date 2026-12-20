// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render} from '@testing-library/react';
import {toast} from 'sonner';
import {OnboardingCompleteRedirect} from './onboarding-complete-redirect';

const replace = vi.fn();
let pathname = '/';
vi.mock('next/navigation', () => ({useRouter: () => ({replace}), usePathname: () => pathname}));
vi.mock('sonner', () => ({toast: {success: vi.fn()}}));

// Rule A — ไป Dashboard เฉพาะตอนตั้งค่าเพิ่งครบ (docs/fix/billing/billing-report-and-setup-ux.md)
describe('OnboardingCompleteRedirect', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        pathname = '/';
    });

    // S2a L2 — ไปหน้าตั้งค่าที่ role เปิดได้ตรงๆ (กติกาเดียวกับ /settings) ไม่ใช่ "/" ที่เด้งกลับมาหน้าเดิม
    it('redirects straight to the settings page it is given when setup turns complete', () => {
        const {rerender} = render(<OnboardingCompleteRedirect isSetupComplete={false} completeHref="/settings/information"/>);
        rerender(<OnboardingCompleteRedirect isSetupComplete={true} completeHref="/settings/information"/>);

        expect(replace).toHaveBeenCalledWith('/settings/information');
        expect(replace).not.toHaveBeenCalledWith('/');
        expect(toast.success).toHaveBeenCalledTimes(1);
    });

    it('uses the profile page for a role without view_setting', () => {
        const {rerender} = render(<OnboardingCompleteRedirect isSetupComplete={false} completeHref="/settings/profile"/>);
        rerender(<OnboardingCompleteRedirect isSetupComplete={true} completeHref="/settings/profile"/>);

        expect(replace).toHaveBeenCalledWith('/settings/profile');
    });

    it('does not redirect when setup was already complete on load', () => {
        const {rerender} = render(<OnboardingCompleteRedirect isSetupComplete={true} completeHref="/settings/information"/>);
        rerender(<OnboardingCompleteRedirect isSetupComplete={true} completeHref="/settings/information"/>);

        expect(replace).not.toHaveBeenCalled();
        expect(toast.success).not.toHaveBeenCalled();
    });

    // B2 มติข้อ 4 — เพิ่มแป้งแรกแล้วตั้งค่าครบ ต้องอยู่หน้าเดิมเพื่อเพิ่มไส้ต่อ (แสดงข้อความ ไม่พาไปหน้าอื่น)
    it('Rule E (B2): ตั้งค่าเพิ่งครบระหว่างอยู่หน้า /settings/* → แสดงข้อความแล้วอยู่หน้าเดิม', () => {
        pathname = '/settings/products';
        const {rerender} = render(<OnboardingCompleteRedirect isSetupComplete={false} completeHref="/settings/information"/>);
        rerender(<OnboardingCompleteRedirect isSetupComplete={true} completeHref="/settings/information"/>);

        expect(toast.success).toHaveBeenCalledTimes(1);
        expect(replace).not.toHaveBeenCalled();
    });

    it('does not redirect while setup is still incomplete', () => {
        const {rerender} = render(<OnboardingCompleteRedirect isSetupComplete={false} completeHref="/settings/information"/>);
        rerender(<OnboardingCompleteRedirect isSetupComplete={false} completeHref="/settings/information"/>);

        expect(replace).not.toHaveBeenCalled();
    });
});
