// @vitest-environment jsdom
import {describe, it, expect, vi, beforeAll} from 'vitest';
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
vi.mock('@/hooks/signOutRequest', () => ({
    signOutUser: vi.fn(),
}));

import {signOutUser} from '@/hooks/signOutRequest';

const profile = {firstName: 'A', lastName: 'B', email: 'a@b.com'};
const workSpace = {name: 'บ้านสุขใจ'};

describe('OnboardingShell', () => {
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
