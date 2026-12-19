// @vitest-environment jsdom
import {afterEach, describe, it, expect} from 'vitest';
import {cleanup, render, screen, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import {PlanPriceTable} from './PlanPriceTable';

// ราคาในหน้าช่วยเหลือมาจากแถว Plan ใน DB เท่านั้น — docs/feature/tenant/plan-price-charm-2026-11.md D2
const plans = [
    {id: 'Basic', name: 'Basic', price: 99, billingPeriodDays: 30, limits: {workspaces: 1, users: 3}},
    {id: 'Pro', name: 'Pro', price: 1299, billingPeriodDays: 30, limits: {workspaces: 5, users: null}},
];

describe('PlanPriceTable', () => {
    afterEach(() => cleanup());

    it('renders the plan table from the plans passed in (no hardcoded prices)', () => {
        render(<PlanPriceTable plans={plans}/>);

        const basic = screen.getByRole('row', {name: /Basic/});
        expect(within(basic).getByText('99 บาท')).toBeInTheDocument();
        expect(within(basic).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['Basic', '99 บาท', '1', '3']);

        const pro = screen.getByRole('row', {name: /Pro/});
        expect(within(pro).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['Pro', '1,299 บาท', '5', 'ไม่จำกัด']);
        // S2a — ตัดคอลัมน์ห้องออก
        expect(screen.queryByRole('columnheader', {name: 'ห้อง'})).not.toBeInTheDocument();
        expect(screen.queryByText('120 บาท')).not.toBeInTheDocument();
    });

    it('shows a pointer to the plan page instead of a table when plans are unavailable', () => {
        render(<PlanPriceTable plans={null}/>);

        expect(screen.queryByRole('table')).not.toBeInTheDocument();
        expect(screen.getByText(/ดูราคาล่าสุดที่หน้าแผนการใช้งาน/)).toBeInTheDocument();
    });

    it('shows the same pointer when no plan is on sale', () => {
        render(<PlanPriceTable plans={[]}/>);

        expect(screen.queryByRole('table')).not.toBeInTheDocument();
        expect(screen.getByText(/ดูราคาล่าสุดที่หน้าแผนการใช้งาน/)).toBeInTheDocument();
    });
});
