// @vitest-environment jsdom
import {beforeAll, describe, expect, it} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {DashboardProfileProvider} from './dashboard-profile-context';
import {PaymentInfoBanner} from './payment-info-banner';
import {IResponseOnboardingChecklistStatus} from '@/server/billing/applications/dto/onboardingChecklist.dto';

// K9-3 — แถบเตือนบนแดชบอร์ดเมื่อหอยังไม่มีช่องทางชำระเงินที่เปิดใช้ (owner decision 5)
// อ่าน checklist สดจาก layout ผ่าน context — ไม่ query เพิ่ม ไม่ cache ดู docs/keen/k9-onboarding-skip-payment-plan.md §K9-3
beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

const checklist = (hasActivePaymentMethod: boolean): IResponseOnboardingChecklistStatus => ({
    hasWorkSpaceProfile: true,
    hasPaymentMethod: true,
    hasCommonExpense: true,
    hasUtilitySetting: true,
    hasBillingConfig: true,
    hasRoom: true,
    paymentSetupSkipped: !hasActivePaymentMethod,
    hasActivePaymentMethod,
});

const renderBanner = (value: IResponseOnboardingChecklistStatus | null) =>
    render(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={value} permissions={[]}>
            <PaymentInfoBanner/>
        </DashboardProfileProvider>,
    );

describe('PaymentInfoBanner', () => {
    it('Rule B1: dashboard banner shows while there is no active payment method', () => {
        renderBanner(checklist(false));

        const banner = screen.getByTestId('payment-info-banner');
        expect(banner).toHaveTextContent('ยังไม่ได้ใส่ข้อมูลรับเงิน');
        expect(screen.getByRole('link', {name: 'ใส่ข้อมูลรับเงิน'})).toHaveAttribute('href', '/settings/payment-methods');
    });

    it('Rule B1: the banner uses the amber warning tone, not red', () => {
        renderBanner(checklist(false));

        const banner = screen.getByTestId('payment-info-banner');
        expect(banner.className).toMatch(/amber/);
        expect(banner.className).not.toMatch(/destructive|red-/);
    });

    it('Rule B2: dashboard banner is hidden once a method is active', () => {
        renderBanner(checklist(true));

        expect(screen.queryByTestId('payment-info-banner')).not.toBeInTheDocument();
    });

    it('fail-open: hidden when the checklist could not be read', () => {
        renderBanner(null);

        expect(screen.queryByTestId('payment-info-banner')).not.toBeInTheDocument();
    });
});
