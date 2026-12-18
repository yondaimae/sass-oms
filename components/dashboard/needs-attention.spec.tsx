// @vitest-environment jsdom
import {describe, it, expect, afterEach} from 'vitest';
import {render, screen, cleanup} from '@testing-library/react';
import '@testing-library/jest-dom';
import {NeedsAttention} from './needs-attention';

describe('NeedsAttention', () => {
    afterEach(cleanup);

    it('Rule J: renders nothing when there are no items', () => {
        const {container} = render(<NeedsAttention items={[]}/>);
        expect(container).toBeEmptyDOMElement();
    });

    it('shows overdue invoices with their total and a link to billing', () => {
        render(<NeedsAttention items={[{type: 'OVERDUE_INVOICES', count: 3, amount: 12500}]}/>);

        expect(screen.getByText('ต้องดำเนินการ')).toBeInTheDocument();
        expect(screen.getByText('บิลเลยกำหนดชำระ 3 ห้อง')).toBeInTheDocument();
        expect(screen.getByText('รวม 12,500.00 บาท')).toBeInTheDocument();
        expect(screen.getByRole('link', {name: 'ดูบิล'})).toHaveAttribute('href', '/billing');
    });

    it('links missing meter readings to the meter record page', () => {
        render(<NeedsAttention items={[{type: 'METER_MISSING', count: 4}]}/>);

        expect(screen.getByText('ยังไม่ได้จดมิเตอร์ 4 ห้อง')).toBeInTheDocument();
        expect(screen.getByRole('link', {name: 'จดมิเตอร์'})).toHaveAttribute('href', '/meter-record');
    });

    it('links a not-yet-generated cycle to billing', () => {
        render(<NeedsAttention items={[{type: 'CYCLE_NOT_GENERATED', count: 1, cycleMonth: 10, cycleYear: 2026}]}/>);

        // 1 พ.ย. เตือนเรื่องรอบ ต.ค. — ระบุเดือนแทน "รอบเดือนนี้" ดู docs/fix/billing/record-and-bill-after-cutoff.md
        expect(screen.getByText('ยังไม่ได้ออกบิลรอบ ต.ค. 2026')).toBeInTheDocument();
        expect(screen.getByRole('link', {name: 'ออกบิล'})).toHaveAttribute('href', '/billing');
    });

    it('links draft invoices to billing', () => {
        render(<NeedsAttention items={[{type: 'DRAFT_INVOICES', count: 5}]}/>);

        expect(screen.getByText('บิลยังไม่ได้ส่ง 5 ห้อง')).toBeInTheDocument();
        expect(screen.getByRole('link', {name: 'ส่งบิล'})).toHaveAttribute('href', '/billing');
    });

    it('renders every item in the given order', () => {
        render(<NeedsAttention items={[
            {type: 'OVERDUE_INVOICES', count: 1, amount: 100},
            {type: 'DRAFT_INVOICES', count: 2},
        ]}/>);

        const items = screen.getAllByRole('listitem');
        expect(items).toHaveLength(2);
        expect(items[0]).toHaveTextContent('บิลเลยกำหนดชำระ 1 ห้อง');
        expect(items[1]).toHaveTextContent('บิลยังไม่ได้ส่ง 2 ห้อง');
    });
});
