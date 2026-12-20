// @vitest-environment jsdom
import {describe, it, expect, vi, beforeAll, beforeEach} from 'vitest';
import {render, screen, fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {OnboardingShell} from './onboarding-shell';

beforeAll(async () => {
    if (!i18next.isInitialized) {
        await i18next.init(getOptions());
    }
});

vi.mock('next/navigation', () => ({
    useRouter: () => ({push: vi.fn()}),
    usePathname: () => '/settings',
}));
// B1 — แถบแจ้งเตือนแผน/ลิงก์พื้นที่ทำงานขึ้นกับ PRODUCT · test เดิมรันโดยเปิด flag (โค้ด platform คงไว้)
const product = vi.hoisted(() => ({PRODUCT: {name: 'Bakery', signupEnabled: false, showPlanUi: true, showWorkspaceSwitcher: true, showHelp: false}}));
vi.mock('@/server/share/config/product', () => product);
vi.mock('@/hooks/signOutRequest', () => ({
    signOutUser: vi.fn(),
}));

import {signOutUser} from '@/hooks/signOutRequest';

const profile = {firstName: 'A', lastName: 'B', email: 'a@b.com'};
const workSpace = {name: 'บ้านสุขใจ'};

describe('OnboardingShell', () => {
    beforeEach(() => {
        Object.assign(product.PRODUCT, {showPlanUi: true, showWorkspaceSwitcher: true});
    });

    it('Rule C (B1): ไม่แสดงแถบแจ้งเตือนแผนและลิงก์พื้นที่ทำงาน เมื่อ flag ปิด', () => {
        Object.assign(product.PRODUCT, {showPlanUi: false, showWorkspaceSwitcher: false});
        render(
            <OnboardingShell profile={profile as any} workSpace={workSpace as any} checklist={null}
                             permissions={['purchase_plan', 'view_workspace']} tenantNotice={{type: 'EXPIRED'}}>
                <div/>
            </OnboardingShell>,
        );
        expect(screen.queryByTestId('tenant-notice')).not.toBeInTheDocument();
        expect(screen.queryByRole('link', {name: /จัดการพื้นที่ทำงานทั้งหมด/})).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: /ออกจากระบบ/})).toBeInTheDocument();
    });

    it('Rule E (B1): หัวข้อต้อนรับพูดถึงร้าน ไม่ใช่หอพัก เมื่อยังไม่มีชื่อร้าน', () => {
        render(
            <OnboardingShell profile={profile as any} workSpace={null} checklist={null} permissions={[]} tenantNotice={null}>
                <div/>
            </OnboardingShell>,
        );
        expect(screen.getByRole('heading', {level: 1})).toHaveTextContent('ร้านของคุณ');
        expect(document.body.textContent).not.toMatch(/หอพัก/);
    });
    it('renders a logout button (no TopBar/Sidebar chrome to log out from otherwise)', () => {
        render(
            <OnboardingShell profile={profile as any} workSpace={workSpace as any} checklist={null} permissions={[]} tenantNotice={null}>
                <div/>
            </OnboardingShell>,
        );
        expect(screen.getByRole('button', {name: /ออกจากระบบ/})).toBeInTheDocument();
    });

    it('calls signOutUser when the logout button is clicked', async () => {
        vi.mocked(signOutUser).mockResolvedValueOnce(undefined as any);
        render(
            <OnboardingShell profile={profile as any} workSpace={workSpace as any} checklist={null} permissions={[]} tenantNotice={null}>
                <div/>
            </OnboardingShell>,
        );
        fireEvent.click(screen.getByRole('button', {name: /ออกจากระบบ/}));
        await vi.waitFor(() => expect(signOutUser).toHaveBeenCalledTimes(1));
    });

    it('Rule A: shows the tenant notice when the tenant is expired', () => {
        render(
            <OnboardingShell profile={profile as any} workSpace={workSpace as any} checklist={null}
                             permissions={['purchase_plan']} tenantNotice={{type: 'EXPIRED'}}>
                <div/>
            </OnboardingShell>,
        );
        expect(screen.getByTestId('tenant-notice')).toHaveAttribute('data-notice-type', 'EXPIRED');
    });

    it('Rule B: shows no tenant notice when there is none', () => {
        render(
            <OnboardingShell profile={profile as any} workSpace={workSpace as any} checklist={null}
                             permissions={[]} tenantNotice={null}>
                <div/>
            </OnboardingShell>,
        );
        expect(screen.queryByTestId('tenant-notice')).not.toBeInTheDocument();
    });

    // K17 Rule G — ช่วงตั้งค่ายังไม่ครบไม่มี Sidebar: ลิงก์ไป /workspaces อยู่ที่ shell แทน settings layout
    // ดู docs/feature/settings/k17-payment-methods-mobile.md ข้อ 4
    it('Rule G: shows the workspace management link while setup is incomplete', () => {
        render(
            <OnboardingShell profile={profile as any} workSpace={workSpace as any} checklist={null}
                             permissions={['view_workspace']} tenantNotice={null}>
                <div/>
            </OnboardingShell>,
        );
        expect(screen.getByRole('link', {name: /จัดการพื้นที่ทำงานทั้งหมด/})).toHaveAttribute('href', '/workspaces');
    });

    it('Rule G: hides the workspace management link without view_workspace', () => {
        render(
            <OnboardingShell profile={profile as any} workSpace={workSpace as any} checklist={null}
                             permissions={[]} tenantNotice={null}>
                <div/>
            </OnboardingShell>,
        );
        expect(screen.queryByRole('link', {name: /จัดการพื้นที่ทำงานทั้งหมด/})).not.toBeInTheDocument();
    });
});
