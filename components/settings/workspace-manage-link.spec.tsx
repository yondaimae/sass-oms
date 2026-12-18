// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';

let pathname = '/settings';
vi.mock('next/navigation', () => ({usePathname: () => pathname}));
import {DashboardProfileProvider} from '@/components/dashboard/dashboard-profile-context';
import {WorkspaceManageLink} from './workspace-manage-link';

const renderWithPermissions = (permissions: string[]) =>
    render(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={null} permissions={permissions}>
            <WorkspaceManageLink/>
        </DashboardProfileProvider>,
    );

describe('WorkspaceManageLink', () => {
    beforeEach(() => {
        pathname = '/settings';
    });

    it('links to /workspaces when the user has view_workspace', () => {
        renderWithPermissions(['view_workspace']);
        expect(screen.getByRole('link', {name: /จัดการพื้นที่ทำงานทั้งหมด/})).toHaveAttribute('href', '/workspaces');
    });

    it('renders nothing when the user lacks view_workspace (e.g. OPERATOR)', () => {
        renderWithPermissions(['view_setting']);
        expect(screen.queryByRole('link', {name: /จัดการพื้นที่ทำงานทั้งหมด/})).not.toBeInTheDocument();
    });

    // APP-18 — ใบสั่งซื้อเป็นเอกสาร (พิมพ์ได้) ไม่ใช่หน้าตั้งค่า ปุ่มจัดการพื้นที่ทำงานไม่เกี่ยวและรกหน้า
    it('is hidden on a plan order page', () => {
        pathname = '/settings/plan/orders/order-1';
        renderWithPermissions(['view_workspace']);
        expect(screen.queryByRole('link', {name: /จัดการพื้นที่ทำงานทั้งหมด/})).not.toBeInTheDocument();
    });
});
