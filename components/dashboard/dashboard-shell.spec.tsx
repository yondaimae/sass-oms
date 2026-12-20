// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from 'vitest';
import {cleanup, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {DashboardShell} from './dashboard-shell';

vi.mock('next/navigation', () => ({
    usePathname: () => '/rooms',
}));
// B1 — แถบแจ้งเตือนแผนแสดงเมื่อ PRODUCT.showPlanUi เท่านั้น · test เดิมของแถบรันโดยเปิด flag (โค้ด platform คงไว้)
const product = vi.hoisted(() => ({PRODUCT: {name: 'Bakery', signupEnabled: false, showPlanUi: true, showWorkspaceSwitcher: false, showHelp: false}}));
vi.mock('@/server/share/config/product', () => product);
vi.mock('@/components/dashboard/sidebar', () => ({Sidebar: () => <div data-testid="sidebar"/>}));
vi.mock('@/components/dashboard/top-bar', () => ({TopBar: () => <div data-testid="top-bar"/>}));

afterEach(() => {
    cleanup();
    product.PRODUCT.showPlanUi = true;
});

const renderShell = (tenantNotice: any, permissions: string[] = []) =>
    render(
        <DashboardShell profile={null} workSpace={null} checklist={null} menuItems={[]} permissions={permissions}
                        tenantNotice={tenantNotice}>
            <div data-testid="child"/>
        </DashboardShell>,
    );

describe('DashboardShell tenant notice', () => {
    it('Rule A: shows the expired notice above the page content', () => {
        renderShell({type: 'EXPIRED'});
        const notice = screen.getByTestId('tenant-notice');
        const child = screen.getByTestId('child');
        expect(notice).toBeInTheDocument();
        expect(notice.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('Rule B: shows no notice when there is none', () => {
        renderShell(null);
        expect(screen.queryByTestId('tenant-notice')).not.toBeInTheDocument();
    });

    it('Rule D: offers the plan link only when the actor has purchase_plan', () => {
        renderShell({type: 'EXPIRED'}, ['purchase_plan']);
        expect(screen.getByRole('link', {name: /ต่ออายุแผน/})).toBeInTheDocument();
        cleanup();
        renderShell({type: 'EXPIRED'}, ['view_room']);
        expect(screen.queryByRole('link', {name: /ต่ออายุแผน/})).not.toBeInTheDocument();
    });

    it('Rule C (B1): ไม่แสดงแถบแจ้งเตือนแผน เมื่อ showPlanUi = false', () => {
        product.PRODUCT.showPlanUi = false;
        renderShell({type: 'EXPIRED'}, ['purchase_plan']);
        expect(screen.queryByTestId('tenant-notice')).not.toBeInTheDocument();
        expect(screen.getByTestId('child')).toBeInTheDocument();
    });
});
