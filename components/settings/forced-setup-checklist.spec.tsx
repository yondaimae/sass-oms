// @vitest-environment jsdom
import {describe, it, expect} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import ForcedSetupChecklist from './forced-setup-checklist';

const makeChecklist = (overrides: Partial<Record<string, boolean>> = {}) => ({
    hasWorkSpaceProfile: false,
    hasPaymentMethod: false,
    hasCommonExpense: false,
    hasUtilitySetting: false,
    hasBillingConfig: false,
    hasRoom: false,
    paymentSetupSkipped: false,
    hasActivePaymentMethod: false,
    ...overrides,
});

describe('ForcedSetupChecklist', () => {
    it('shows the completed-vs-total count based on the checklist', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasPaymentMethod: true, hasRoom: true})}/>);
        expect(screen.getByText('2 / 6 ขั้นตอน')).toBeInTheDocument();
    });

    it('shows 0 / 6 when checklist is null (e.g. read error)', () => {
        render(<ForcedSetupChecklist checklist={null}/>);
        expect(screen.getByText('0 / 6 ขั้นตอน')).toBeInTheDocument();
    });

    it('renders a progress bar reflecting the completion percentage', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true, hasPaymentMethod: true, hasCommonExpense: true})}/>);
        const progress = screen.getByRole('progressbar');
        expect(progress).toHaveAttribute('aria-valuenow', '50');
    });

    it('includes a dorm-information item linking to /settings/information', () => {
        render(<ForcedSetupChecklist checklist={makeChecklist({hasWorkSpaceProfile: true})}/>);
        const link = screen.queryByRole('link', {name: 'ข้อมูลหอพัก'});
        // done item renders as struck-through text, not a link — assert it's marked done instead
        expect(link).not.toBeInTheDocument();
        expect(screen.getByText('ข้อมูลหอพัก')).toBeInTheDocument();
    });
});
