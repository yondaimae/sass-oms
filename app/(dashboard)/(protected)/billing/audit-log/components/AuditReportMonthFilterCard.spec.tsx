// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom';
import {AuditReportMonthFilterCard} from './AuditReportMonthFilterCard';

describe('AuditReportMonthFilterCard', () => {
    it('shows the current month/year label on the trigger button', () => {
        render(<AuditReportMonthFilterCard month={7} year={2026} onChange={vi.fn()}/>);
        expect(screen.getByRole('button', {name: /กรกฎาคม 2026/})).toBeInTheDocument();
    });

    it('calls onChange with the selected month and year when a month is picked from the grid', () => {
        const onChange = vi.fn();
        render(<AuditReportMonthFilterCard month={7} year={2026} onChange={onChange}/>);

        fireEvent.click(screen.getByRole('button', {name: /กรกฎาคม 2026/}));
        fireEvent.click(screen.getByRole('button', {name: 'ม.ค.'}));

        expect(onChange).toHaveBeenCalledExactlyOnceWith(1, 2026);
    });
});
