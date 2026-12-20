// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {render, screen, fireEvent, cleanup} from '@testing-library/react';
import '@testing-library/jest-dom';
import {Sidebar} from './sidebar';
import type {MenuTreeNode} from '@/server/tenant/domain/services/menuAccess.service';

// B1 — ร้านเดียว: ซ่อนคู่มือ/แผนราคา/พื้นที่ทำงานด้วย PRODUCT (โค้ด platform คงไว้)
const product = vi.hoisted(() => ({PRODUCT: {name: 'Bakery', signupEnabled: false, showPlanUi: false, showWorkspaceSwitcher: false, showHelp: false}}));
vi.mock('@/server/share/config/product', () => product);

let mockPathname = '/';
vi.mock('next/navigation', () => ({
    usePathname: () => mockPathname,
}));

// เมนู "ใบแจ้งหนี้" ตอนนี้มาจาก Menu table แล้ว (parent + children ผ่าน parentId nesting) — ดู
// docs/feature/billing/dynamic-menu-and-permission.md
const billingMenuItem: MenuTreeNode = {
    id: 'menu-billing',
    title: 'ใบแจ้งหนี้',
    url: '/billing',
    icon: 'receipt',
    newTab: false,
    number: 4,
    children: [
        {id: 'menu-billing-1', title: 'ใบแจ้งหนี้', url: '/billing', icon: 'receipt', newTab: false, number: 1, children: []},
        {id: 'menu-billing-2', title: 'รายงานบิล', url: '/billing/report', icon: 'file-bar-chart', newTab: false, number: 2, children: []},
        {id: 'menu-billing-3', title: 'ประวัติการดำเนินการ', url: '/billing/audit-log', icon: 'clipboard-list', newTab: false, number: 3, children: []},
    ],
};

// เมนู "ตั้งค่าระบบ" ตอนนี้มาจาก Menu table แล้วเช่นกัน (parent + 9 children) — ดู
// docs/feature/settings/dynamic-menu-and-permission.md — url ของ parent ต้องเป็น '/settings' ตรงๆ เพราะ
// sidebar.tsx ผูก data-tour="nav-settings" ด้วยการ match url นี้ (toNavItem)
const settingsMenuItem: MenuTreeNode = {
    id: 'menu-settings',
    title: 'ตั้งค่าระบบ',
    url: '/settings',
    icon: 'settings',
    newTab: false,
    number: 5,
    children: [
        {id: 'menu-settings-1', title: 'ข้อมูลหอพัก', url: '/settings/information', icon: 'bed-double', newTab: false, number: 1, children: []},
        {id: 'menu-settings-2', title: 'สร้างห้องพัก', url: '/settings/rooms', icon: 'room', newTab: false, number: 2, children: []},
        {id: 'menu-settings-3', title: 'ตั้งค่าใบแจ้งหนี้', url: '/settings/billing-config', icon: 'receipt', newTab: false, number: 3, children: []},
        {id: 'menu-settings-4', title: 'อัตราค่าสาธารณูปโภค', url: '/settings/utility-rates', icon: 'zap', newTab: false, number: 4, children: []},
        {id: 'menu-settings-5', title: 'ค่าใช้จ่ายส่วนกลาง', url: '/settings/common-expenses', icon: 'dollar-sign', newTab: false, number: 5, children: []},
        {id: 'menu-settings-6', title: 'ค่าบริการเสริมรายเดือน', url: '/settings/room-subscription', icon: 'calendar-days', newTab: false, number: 6, children: []},
        {id: 'menu-settings-7', title: 'ค่าใช้จ่ายพิเศษ', url: '/settings/special-charge', icon: 'credit-card', newTab: false, number: 7, children: []},
        {id: 'menu-settings-8', title: 'ส่วนลด/ส่วนเพิ่ม', url: '/settings/adjustment', icon: 'badge-percent', newTab: false, number: 8, children: []},
        {id: 'menu-settings-9', title: 'ช่องทางการชำระเงิน', url: '/settings/payment-methods', icon: 'qr-code', newTab: false, number: 9, children: []},
    ],
};

function renderSidebar(menuItems: MenuTreeNode[] = []) {
    return render(<Sidebar isOpen={true} onClose={() => {}} menuItems={menuItems}/>);
}

describe('Sidebar', () => {
    beforeEach(() => {
        mockPathname = '/';
        Object.assign(product.PRODUCT, {showPlanUi: false, showWorkspaceSwitcher: false, showHelp: false});
    });

    afterEach(() => {
        cleanup();
    });

    it('collapses both groups by default when on an unrelated page', () => {
        renderSidebar([billingMenuItem, settingsMenuItem]);

        expect(screen.queryByText('รายงานบิล')).not.toBeInTheDocument();
        expect(screen.queryByText('ข้อมูลหอพัก')).not.toBeInTheDocument();
    });

    it('auto-expands only the "ใบแจ้งหนี้" group when its child route is active', () => {
        mockPathname = '/billing/report';
        renderSidebar([billingMenuItem, settingsMenuItem]);

        expect(screen.getByText('รายงานบิล')).toBeInTheDocument();
        expect(screen.queryByText('ข้อมูลหอพัก')).not.toBeInTheDocument();
    });

    it('auto-expands only the "ตั้งค่าระบบ" group when its child route is active', () => {
        mockPathname = '/settings/rooms';
        renderSidebar([billingMenuItem, settingsMenuItem]);

        expect(screen.getByText('สร้างห้องพัก')).toBeInTheDocument();
        expect(screen.queryByText('รายงานบิล')).not.toBeInTheDocument();
    });

    it('expanding "ใบแจ้งหนี้" does not also expand "ตั้งค่าระบบ" (regression: groups no longer share one toggle state)', () => {
        renderSidebar([billingMenuItem, settingsMenuItem]);

        fireEvent.click(screen.getAllByText('ใบแจ้งหนี้')[0]);

        expect(screen.getByText('รายงานบิล')).toBeInTheDocument();
        expect(screen.queryByText('ข้อมูลหอพัก')).not.toBeInTheDocument();
    });

    it('collapsing "ตั้งค่าระบบ" after it was auto-expanded does not collapse "ใบแจ้งหนี้"', () => {
        mockPathname = '/settings/rooms';
        renderSidebar([billingMenuItem, settingsMenuItem]);

        fireEvent.click(screen.getAllByText('ใบแจ้งหนี้')[0]);
        expect(screen.getByText('รายงานบิล')).toBeInTheDocument();

        fireEvent.click(screen.getByText('ตั้งค่าระบบ'));
        expect(screen.queryByText('สร้างห้องพัก')).not.toBeInTheDocument();
        expect(screen.getByText('รายงานบิล')).toBeInTheDocument();
    });

    it('does not highlight "ตั้งค่าระบบ" or expand it when on the personal profile settings page', () => {
        mockPathname = '/settings/profile';
        renderSidebar([settingsMenuItem]);

        expect(screen.queryByText('ข้อมูลหอพัก')).not.toBeInTheDocument();
    });

    it('only the "ตั้งค่าระบบ" group carries the nav-settings tour anchor', () => {
        renderSidebar([settingsMenuItem]);

        const anchors = document.querySelectorAll('[data-tour="nav-settings"]');
        expect(anchors).toHaveLength(1);
        expect(anchors[0]).toHaveTextContent('ตั้งค่าระบบ');
    });

    it('calls onClose when a leaf nav item is clicked', () => {
        const onClose = vi.fn();
        render(<Sidebar isOpen={true} onClose={onClose} menuItems={[
            {id: 'menu-users', title: 'เจ้าหน้าที่', url: '/users', icon: 'users', newTab: false, number: 2, children: []},
        ]}/>);

        fireEvent.click(screen.getByText('เจ้าหน้าที่'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('renders a menu item passed in via menuItems (e.g. Dashboard)', () => {
        renderSidebar([
            {id: 'menu-1', title: 'แดชบอร์ด', url: '/', icon: 'dashboard', newTab: false, number: 1, children: []},
        ]);

        expect(screen.getByText('แดชบอร์ด')).toBeInTheDocument();
    });

    it('renders no dynamic item when menuItems is empty (role/plan has no visible feature)', () => {
        renderSidebar([]);

        expect(screen.queryByText('แดชบอร์ด')).not.toBeInTheDocument();
    });

    it('renders a nested menu item (parent + children) from menuItems, collapsed by default', () => {
        renderSidebar([billingMenuItem]);

        expect(screen.getAllByText('ใบแจ้งหนี้').length).toBeGreaterThan(0);
        expect(screen.queryByText('ประวัติการดำเนินการ')).not.toBeInTheDocument();
    });

    it('renders all 9 "ตั้งค่าระบบ" children in order when expanded', () => {
        mockPathname = '/settings/information';
        renderSidebar([settingsMenuItem]);

        const expected = [
            'ข้อมูลหอพัก', 'สร้างห้องพัก', 'ตั้งค่าใบแจ้งหนี้', 'อัตราค่าสาธารณูปโภค', 'ค่าใช้จ่ายส่วนกลาง',
            'ค่าบริการเสริมรายเดือน', 'ค่าใช้จ่ายพิเศษ', 'ส่วนลด/ส่วนเพิ่ม', 'ช่องทางการชำระเงิน',
        ];
        for (const label of expected) {
            expect(screen.getByText(label)).toBeInTheDocument();
        }
    });

    it('shows the running app version in the footer for the signed-in user', () => {
        render(<Sidebar isOpen={true} onClose={() => {}} menuItems={[]} appVersion="v0.7.0"/>);
        expect(screen.getByTestId('app-version')).toHaveTextContent('v0.7.0');
    });

    // B1 Rule C — ร้านไม่เห็นส่วน platform
    describe('B1 Rule C', () => {
        const workspacesMenu: MenuTreeNode = {
            id: 'menu-ws', title: 'พื้นที่ทำงาน', url: '/workspaces', icon: 'building', newTab: false, number: 0, children: [],
        };

        it('Rule C: sidebar ไม่มีคู่มือ ลิงก์แผนราคา หรือพื้นที่ทำงาน', () => {
            renderSidebar([workspacesMenu, settingsMenuItem]);

            expect(screen.queryByText('คู่มือการใช้งาน')).not.toBeInTheDocument();
            expect(document.querySelector('a[href="/help"]')).toBeNull();
            expect(screen.queryByText('จัดการแผนการใช้งาน')).not.toBeInTheDocument();
            expect(document.querySelector('a[href="/settings/plan"]')).toBeNull();
            expect(screen.queryByText('พื้นที่ทำงาน')).not.toBeInTheDocument();
            expect(document.querySelector('a[href="/workspaces"]')).toBeNull();
            expect(screen.getByText('ตั้งค่าระบบ')).toBeInTheDocument();
        });

        it('แสดงคู่มือ แผนราคา และพื้นที่ทำงานเมื่อเปิด flag (โค้ด platform คงไว้)', () => {
            Object.assign(product.PRODUCT, {showPlanUi: true, showWorkspaceSwitcher: true, showHelp: true});
            renderSidebar([workspacesMenu]);

            expect(document.querySelector('a[href="/help"]')).not.toBeNull();
            expect(document.querySelector('a[href="/settings/plan"]')).not.toBeNull();
            expect(document.querySelector('a[href="/workspaces"]')).not.toBeNull();
        });

        it('ยังแสดงเวอร์ชันแอปเมื่อซ่อนการ์ดแผนราคา', () => {
            render(<Sidebar isOpen={true} onClose={() => {}} menuItems={[]} appVersion="v0.7.0"/>);
            expect(screen.getByTestId('app-version')).toHaveTextContent('v0.7.0');
        });
    });
});
