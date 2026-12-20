// @vitest-environment jsdom
import {describe, it, expect} from 'vitest';
import {render as rtlRender, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import type {ReactElement} from 'react';
import ForcedSetupChecklist from './forced-setup-checklist';
import {DashboardProfileProvider} from '@/components/dashboard/dashboard-profile-context';

// checklist อยู่ใต้ DashboardProfileProvider เสมอ (settings layout อยู่ใน shell) — ค่าเริ่มต้นเป็น OWNER (มี view_setting)
const render = (ui: ReactElement, permissions: string[] = ['view_setting', 'view_product', 'view_pack_type']) =>
    rtlRender(
        <DashboardProfileProvider profile={null} workSpace={null} checklist={null} permissions={permissions}>
            {ui}
        </DashboardProfileProvider>,
    );

// S2a — checklist ร้านขนม: ขั้นบังคับมีแค่ข้อมูลร้าน (docs/feature/bakery/S2a-remove-dorm-business-code.md)
// B2 — + สินค้าและตัวเลือก (docs/feature/bakery/B2-products-attributes.md)
const makeChecklist = (overrides: Partial<Record<string, boolean>> = {}) => ({
    hasWorkSpaceProfile: false,
    hasProduct: false,
    hasPackType: false,
    hasPaymentMethod: false,
    hasActivePaymentMethod: false,
    ...overrides,
});

describe('ForcedSetupChecklist', () => {
    it('shows the completed-vs-total count based on the checklist', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true})}/>);
        expect(screen.getByText('1 / 3 ขั้นตอน')).toBeInTheDocument();
    });

    it('shows 0 / 3 when checklist is null (e.g. read error)', () => {
        render(<ForcedSetupChecklist checklist={null}/>);
        expect(screen.getByText('0 / 3 ขั้นตอน')).toBeInTheDocument();
    });

    it('renders a progress bar reflecting the completion percentage', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist()}/>);
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    });

    it('Rule A: a payment method is not a required step — having none still counts the setup as done', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true, hasProduct: true, hasPackType: true, hasPaymentMethod: false})}/>);
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
        expect(screen.queryByText('ช่องทางการชำระเงิน')).not.toBeInTheDocument();
    });

    it('Rule A: lists no dorm steps (rooms, utilities, common expenses, billing cycle)', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist()}/>);
        for (const label of ['ค่าใช้จ่ายส่วนกลาง', 'ค่าสาธารณูปโภค', 'รอบบิล', 'สร้างห้องพัก']) {
            expect(screen.queryByText(label)).not.toBeInTheDocument();
        }
    });

    it('links the shop-information step to /settings/information while it is not done', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist()}/>);
        expect(screen.getByRole('link', {name: 'ข้อมูลร้าน'})).toHaveAttribute('href', '/settings/information');
    });

    // B1 Rule D — OPERATOR ไม่มี view_setting: ลิงก์ไปหน้าข้อมูลร้านจะเด้ง access-denied → แสดงเป็นข้อความรอเจ้าของร้านแทน
    it('Rule D (B1): OPERATOR ไม่เห็นลิงก์ไปหน้าบังคับที่ไม่มีสิทธิ์เปิด แต่ยังเห็นว่ารอเจ้าของร้านตั้งค่า', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist()}/>, ['change_profile']);
        expect(screen.queryByRole('link', {name: /ข้อมูลร้าน/})).not.toBeInTheDocument();
        expect(screen.getByText('ข้อมูลร้าน')).toBeInTheDocument();
        expect(screen.getAllByText(/รอเจ้าของร้านตั้งค่า/).length).toBeGreaterThan(0);
    });

    it('Rule E (B2): มีขั้น สินค้าและตัวเลือก ลิงก์ไป /settings/products จนกว่าจะมีแป้งที่เปิดอยู่', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true})}/>);
        expect(screen.getByRole('link', {name: 'สินค้าและตัวเลือก'})).toHaveAttribute('href', '/settings/products');
    });

    it('Rule E (B2): role ที่ไม่มี view_product เห็นขั้นสินค้าเป็นข้อความรอเจ้าของร้าน ไม่ใช่ลิงก์', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true})}/>, ['view_setting']);
        expect(screen.queryByRole('link', {name: /สินค้าและตัวเลือก/})).not.toBeInTheDocument();
        expect(screen.getByText('สินค้าและตัวเลือก')).toBeInTheDocument();
    });

    // B3 Rule F — docs/feature/bakery/B3-pack-types-presets.md
    it('Rule F (B3): มีขั้น แพ็ก ลิงก์ไป /settings/pack-types จนกว่าจะมีแพ็กที่เปิดอยู่ · ไม่มีขั้นสูตร', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true, hasProduct: true})}/>);
        expect(screen.getByRole('link', {name: 'แพ็ก'})).toHaveAttribute('href', '/settings/pack-types');
        expect(screen.queryByText('สูตร')).not.toBeInTheDocument();
    });
});
