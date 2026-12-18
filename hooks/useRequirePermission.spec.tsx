// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render} from '@testing-library/react';
import {useRequirePermission} from './useRequirePermission';
import {DashboardProfileProvider} from '@/components/dashboard/dashboard-profile-context';

vi.mock('next/navigation', () => ({redirect: vi.fn()}));

import {redirect} from 'next/navigation';

function TestComponent({permissionKey}: { permissionKey: string }) {
    useRequirePermission(permissionKey);
    return null;
}

function renderWithPermissions(permissions: string[], permissionKey: string) {
    return render(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={null} permissions={permissions}>
            <TestComponent permissionKey={permissionKey}/>
        </DashboardProfileProvider>,
    );
}

describe('useRequirePermission', () => {
    beforeEach(() => vi.clearAllMocks());

    it('redirects to /access-denied when the actor lacks the required permission', () => {
        renderWithPermissions(['view_dashboard'], 'view_room');

        expect(redirect).toHaveBeenCalledWith('/access-denied');
    });

    it('does not redirect when the actor has the required permission', () => {
        renderWithPermissions(['view_room'], 'view_room');

        expect(redirect).not.toHaveBeenCalled();
    });
});
