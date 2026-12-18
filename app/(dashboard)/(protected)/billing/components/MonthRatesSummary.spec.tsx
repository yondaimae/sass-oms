// @vitest-environment jsdom
import {describe, expect, it} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {MonthRatesSummary} from './MonthRatesSummary';

type Meter = {type: 'WATER' | 'ELECTRIC'; unitPrice: number};
const room = (roomId: string, ...meter: Meter[]) => ({roomId, meter});

// release v0.10.0 ข้อ 6 — docs/feature/billing/show-month-rates.md
describe('MonthRatesSummary', () => {
    it('Rule A: shows the single rate without a mixed-rate warning', () => {
        render(<MonthRatesSummary rows={[
            room('r1', {type: 'WATER', unitPrice: 18}, {type: 'ELECTRIC', unitPrice: 8}),
            room('r2', {type: 'WATER', unitPrice: 18}, {type: 'ELECTRIC', unitPrice: 8}),
        ]}/>);

        expect(screen.getByText('อัตราค่าหน่วยที่ใช้เดือนนี้ (จากเลขมิเตอร์)')).toBeInTheDocument();
        expect(screen.getByTestId('month-rate-WATER')).toHaveTextContent('ค่าน้ำประปา ฿18.00/หน่วย');
        expect(screen.getByTestId('month-rate-ELECTRIC')).toHaveTextContent('ค่าไฟฟ้า ฿8.00/หน่วย');
        expect(screen.queryByText(/มากกว่า 1 อัตรา/)).not.toBeInTheDocument();
        expect(screen.queryByText(/ห้อง/)).not.toBeInTheDocument();
    });

    it('Rule B: shows every rate with its room count and a Thai mixed-rate warning naming the utility', () => {
        render(<MonthRatesSummary rows={[
            room('r1', {type: 'ELECTRIC', unitPrice: 8}),
            room('r2', {type: 'ELECTRIC', unitPrice: 8}),
            room('r3', {type: 'ELECTRIC', unitPrice: 9.5}),
            room('r4', {type: 'WATER', unitPrice: 18}),
        ]}/>);

        const electric = screen.getByTestId('month-rate-ELECTRIC');
        expect(electric).toHaveTextContent('฿8.00/หน่วย — 2 ห้อง');
        expect(electric).toHaveTextContent('฿9.50/หน่วย — 1 ห้อง');
        expect(screen.getByRole('alert')).toHaveTextContent(
            'เดือนนี้มีค่าไฟฟ้ามากกว่า 1 อัตรา — มักเกิดจากการเปลี่ยนอัตราหลังบิลบางห้องเผยแพร่หรือชำระแล้ว (บิลเหล่านั้นคงอัตราเดิม) ดูอัตราของแต่ละห้องได้ในบิลของห้องนั้น',
        );
        // ค่าน้ำอัตราเดียว — ไม่มีจำนวนห้อง ไม่มีคำเตือนของค่าน้ำ
        expect(screen.getByTestId('month-rate-WATER')).toHaveTextContent('ค่าน้ำประปา ฿18.00/หน่วย');
        expect(screen.queryByText(/มีค่าน้ำประปามากกว่า 1 อัตรา/)).not.toBeInTheDocument();
    });

    it('Rule D: renders nothing when the month has no readings', () => {
        const {container} = render(<MonthRatesSummary rows={[room('r1'), room('r2')]}/>);
        expect(container).toBeEmptyDOMElement();
    });

    it('Rule D: leaves out a utility with no readings', () => {
        render(<MonthRatesSummary rows={[room('r1', {type: 'WATER', unitPrice: 18})]}/>);
        expect(screen.getByTestId('month-rate-WATER')).toBeInTheDocument();
        expect(screen.queryByTestId('month-rate-ELECTRIC')).not.toBeInTheDocument();
    });
});
