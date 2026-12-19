// @vitest-environment jsdom
import {describe, it, expect} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import ForcedSetupChecklist from './forced-setup-checklist';

// S2a — checklist ร้านขนม: ขั้นบังคับมีแค่ข้อมูลร้าน (docs/feature/bakery/S2a-remove-dorm-business-code.md)
const makeChecklist = (overrides: Partial<Record<string, boolean>> = {}) => ({
    hasWorkSpaceProfile: false,
    hasPaymentMethod: false,
    paymentSetupSkipped: false,
    hasActivePaymentMethod: false,
    ...overrides,
});

describe('ForcedSetupChecklist', () => {
    it('shows the completed-vs-total count based on the checklist', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true})}/>);
        expect(screen.getByText('1 / 1 ขั้นตอน')).toBeInTheDocument();
    });

    it('shows 0 / 1 when checklist is null (e.g. read error)', () => {
        render(<ForcedSetupChecklist checklist={null}/>);
        expect(screen.getByText('0 / 1 ขั้นตอน')).toBeInTheDocument();
    });

    it('renders a progress bar reflecting the completion percentage', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist()}/>);
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    });

    it('Rule A: a payment method is not a required step — having none still counts the setup as done', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true, hasPaymentMethod: false})}/>);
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
        expect(screen.getByRole('link', {name: 'ข้อมูลหอพัก'})).toHaveAttribute('href', '/settings/information');
    });
});
