// @vitest-environment jsdom
import {describe, it, expect, vi} from 'vitest';
import {render, screen, fireEvent} from '@testing-library/react';
import '@testing-library/jest-dom';
import {MonthYearPicker} from './MonthYearPicker';

describe('MonthYearPicker', () => {
    it('shows the current month/year label on the trigger button', () => {
        render(<MonthYearPicker month={7} year={2026} onChange={vi.fn()}/>);
        expect(screen.getByRole('button', {name: /กรกฎาคม 2026/})).toBeInTheDocument();
    });

    it('calls onChange with the clicked month and the currently displayed year', () => {
        const onChange = vi.fn();
        render(<MonthYearPicker month={7} year={2026} onChange={onChange}/>);

        fireEvent.click(screen.getByRole('button', {name: /กรกฎาคม 2026/}));
        fireEvent.click(screen.getByRole('button', {name: 'ม.ค.'}));

        expect(onChange).toHaveBeenCalledExactlyOnceWith(1, 2026);
    });

    it('closes the popover after selecting a month', () => {
        render(<MonthYearPicker month={7} year={2026} onChange={vi.fn()}/>);
        fireEvent.click(screen.getByRole('button', {name: /กรกฎาคม 2026/}));
        fireEvent.click(screen.getByRole('button', {name: 'ม.ค.'}));
        expect(screen.queryByRole('button', {name: 'ม.ค.'})).not.toBeInTheDocument();
    });

    it('calls onChange with the navigated year (not the original year prop) after paging the year forward', () => {
        const onChange = vi.fn();
        render(<MonthYearPicker month={7} year={2026} onChange={onChange}/>);

        fireEvent.click(screen.getByRole('button', {name: /กรกฎาคม 2026/}));
        fireEvent.click(screen.getByRole('button', {name: 'ปีถัดไป'}));
        fireEvent.click(screen.getByRole('button', {name: 'ม.ค.'}));

        expect(onChange).toHaveBeenCalledExactlyOnceWith(1, 2027);
    });

    it('resets the displayed year back to the year prop each time the popover re-opens', () => {
        const onChange = vi.fn();
        render(<MonthYearPicker month={7} year={2026} onChange={onChange}/>);

        // เปิด popover, เลื่อนปีไปข้างหน้าโดยไม่เลือกเดือน แล้วปิด (คลิกนอก trigger จำลองด้วยการกด escape ไม่ได้ตรงๆ
        // ใน jsdom ง่ายๆ — ใช้วิธีเปิด/ปิดผ่าน trigger ซ้ำแทน ตรวจว่าปีที่แสดงกลับมาเป็น year prop เดิม)
        fireEvent.click(screen.getByRole('button', {name: /กรกฎาคม 2026/}));
        fireEvent.click(screen.getByRole('button', {name: 'ปีถัดไป'}));
        expect(screen.getByText('2027')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: /กรกฎาคม 2026/}));

        fireEvent.click(screen.getByRole('button', {name: /กรกฎาคม 2026/}));
        expect(screen.getByText('2026')).toBeInTheDocument();
    });
});
