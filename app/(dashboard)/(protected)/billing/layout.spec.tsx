// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import BillingLayout from './layout';
import {DashboardProfileProvider} from '@/components/dashboard/dashboard-profile-context';

vi.mock('next/navigation', () => ({redirect: vi.fn()}));

import {redirect} from 'next/navigation';

function renderBillingLayout(permissions: string[]) {
    return render(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={null} permissions={permissions}>
            <BillingLayout>
                <div>billing children</div>
            </BillingLayout>
        </DashboardProfileProvider>,
    );
}

describe('BillingLayout', () => {
    beforeEach(() => vi.clearAllMocks());

    it('redirects to /access-denied when the actor lacks view_billing', () => {
        renderBillingLayout(['view_room']);

        expect(redirect).toHaveBeenCalledWith('/access-denied');
    });

    it('does not redirect when the actor has view_billing', () => {
        renderBillingLayout(['view_billing']);

        expect(redirect).not.toHaveBeenCalled();
        expect(screen.getByText('billing children')).toBeInTheDocument();
    });
});
