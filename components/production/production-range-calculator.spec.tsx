// @vitest-environment jsdom
import {describe, it, expect, vi, beforeAll, beforeEach, afterEach} from 'vitest';
import {render, screen, cleanup, fireEvent, waitFor, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {ProductionRangeCalculator} from './production-range-calculator';
import {productionRangeAction} from '@/server/order/infrastructure/actions/productionRange.action';
import {IResponseProductionRange} from '@/server/order/applications/production-range-read/productionRangeRead.orchestrator';

// B8 — การ์ด "คำนวณยอดที่ต้องทำ" (docs/feature/bakery/B8-production-range.md)
vi.mock('@/server/order/infrastructure/actions/productionRange.action', () => ({productionRangeAction: vi.fn()}));

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const TODAY = '2026-12-23';
const RESULT: IResponseProductionRange = {
    from: '2026-12-23', to: '2026-12-29', orderCount: 4, totalBalls: 323,
    groups: [
        {productId: 'p-kati', productName: 'แป้งกะทิ', totalBalls: 100, items: [{productAttributeId: 'a1', attributeName: 'ดาร์กช็อค', ballCount: 100}]},
        {productId: 'p-thai', productName: 'แป้งชาไทย', totalBalls: 223, items: [
            {productAttributeId: null, attributeName: null, ballCount: 5},
            {productAttributeId: 'a2', attributeName: 'ดาร์กช็อค', ballCount: 218},
        ]},
    ],
    fillings: [{name: 'ดาร์กช็อค', ballCount: 318}],
};

const fromInput = () => screen.getByLabelText('วันส่งเริ่มต้น') as HTMLInputElement;
const toInput = () => screen.getByLabelText('วันส่งสิ้นสุด') as HTMLInputElement;
const submit = () => fireEvent.click(screen.getByRole('button', {name: 'คำนวณ'}));
const resultBox = () => screen.getByTestId('production-range-result');

describe('ProductionRangeCalculator — B8', () => {
    it('ค่าเริ่มต้น = วันนี้ ถึง วันนี้ + 6 · ไม่คำนวณตอนเปิดหน้า/ตอนเปลี่ยนวัน', async () => {
        render(<ProductionRangeCalculator today={TODAY}/>);
        expect(fromInput()).toHaveValue('2026-12-23');
        expect(toInput()).toHaveValue('2026-12-29');
        fireEvent.change(toInput(), {target: {value: '2026-12-30'}});
        fireEvent.blur(toInput());
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(productionRangeAction).not.toHaveBeenCalled();
        expect(resultBox()).toHaveAttribute('aria-live', 'polite');
        expect(resultBox()).toBeEmptyDOMElement();
    });

    it('กดคำนวณ → เรียก action ด้วยช่วงที่เลือก → แสดงยอดรวม · ช่วง/จำนวน · การ์ดต่อแป้ง · รวมต่อไส้', async () => {
        vi.mocked(productionRangeAction).mockResolvedValueOnce(RESULT);
        render(<ProductionRangeCalculator today={TODAY}/>);
        submit();
        await waitFor(() => expect(screen.getByTestId('production-range-total')).toHaveTextContent('323'));
        expect(productionRangeAction).toHaveBeenCalledWith({from: '2026-12-23', to: '2026-12-29'});
        expect(resultBox()).toHaveTextContent('ต้องทำทั้งหมด');
        expect(screen.getByTestId('production-range-sub')).toHaveTextContent('23–29 ธ.ค. 2569 · 2 แป้ง · 1 ไส้ · 4 ออเดอร์');
        expect(resultBox()).toHaveTextContent('แป้งกะทิ');
        expect(resultBox()).toHaveTextContent('แป้งชาไทย');
        const fillings = screen.getByTestId('production-range-fillings');
        expect(fillings).toHaveTextContent('รวมต่อไส้');
        expect(within(fillings).getByText('ดาร์กช็อค')).toBeInTheDocument();
        expect(fillings).toHaveTextContent('318');
    });

    it('Enter ในช่องวันที่ก็คำนวณ (submit ฟอร์ม)', async () => {
        vi.mocked(productionRangeAction).mockResolvedValueOnce(RESULT);
        render(<ProductionRangeCalculator today={TODAY}/>);
        fireEvent.submit(fromInput().form!);
        await waitFor(() => expect(productionRangeAction).toHaveBeenCalledTimes(1));
    });

    it('ระหว่างคำนวณ: ปุ่ม disabled ข้อความ "กำลังคำนวณ…"', async () => {
        let resolve: (value: IResponseProductionRange) => void = () => undefined;
        vi.mocked(productionRangeAction).mockReturnValueOnce(new Promise((done) => {
            resolve = done;
        }));
        render(<ProductionRangeCalculator today={TODAY}/>);
        submit();
        const loading = await screen.findByRole('button', {name: 'กำลังคำนวณ…'});
        expect(loading).toBeDisabled();
        resolve(RESULT);
        await waitFor(() => expect(screen.getByRole('button', {name: 'คำนวณ'})).toBeEnabled());
    });

    it('วันสิ้นสุดก่อนวันเริ่มต้น → error ใต้ช่อง · ไม่เรียก action · ซ่อนผลเดิม', async () => {
        vi.mocked(productionRangeAction).mockResolvedValueOnce(RESULT);
        render(<ProductionRangeCalculator today={TODAY}/>);
        submit();
        await screen.findByTestId('production-range-total');
        fireEvent.change(toInput(), {target: {value: '2026-12-20'}});
        submit();
        expect(await screen.findByText('วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น')).toBeInTheDocument();
        expect(toInput()).toHaveAttribute('aria-invalid', 'true');
        expect(productionRangeAction).toHaveBeenCalledTimes(1);
        expect(screen.queryByTestId('production-range-total')).not.toBeInTheDocument();
    });

    it('ช่องว่าง → required ใต้ช่อง · ไม่เรียก action', async () => {
        render(<ProductionRangeCalculator today={TODAY}/>);
        fireEvent.change(fromInput(), {target: {value: ''}});
        submit();
        expect(await screen.findByText('คุณต้องกรอกข้อมูลนี้')).toBeInTheDocument();
        expect(fromInput()).toHaveAttribute('aria-invalid', 'true');
        expect(productionRangeAction).not.toHaveBeenCalled();
    });

    it('ไม่มีออเดอร์ค้างในช่วง → "ไม่มีออเดอร์ค้างในช่วงนี้" · ไม่มีการ์ดรวมต่อไส้', async () => {
        vi.mocked(productionRangeAction).mockResolvedValueOnce({from: '2026-12-24', to: '2026-12-24', orderCount: 0, totalBalls: 0, groups: [], fillings: []});
        render(<ProductionRangeCalculator today={TODAY}/>);
        submit();
        expect(await screen.findByText('ไม่มีออเดอร์ค้างในช่วงนี้')).toBeInTheDocument();
        expect(screen.queryByTestId('production-range-fillings')).not.toBeInTheDocument();
        expect(resultBox()).toHaveTextContent('24 ธ.ค. 2569');
    });

    it('มีลูกแต่ไม่มีไส้เลย → ซ่อนการ์ดรวมต่อไส้', async () => {
        vi.mocked(productionRangeAction).mockResolvedValueOnce({...RESULT, groups: [RESULT.groups[0]], fillings: []});
        render(<ProductionRangeCalculator today={TODAY}/>);
        submit();
        await screen.findByTestId('production-range-total');
        expect(screen.queryByTestId('production-range-fillings')).not.toBeInTheDocument();
    });

    it('action ล้มเหลว → ซ่อนผลเดิม แสดง error · กดใหม่ได้', async () => {
        vi.mocked(productionRangeAction).mockResolvedValueOnce(RESULT);
        vi.mocked(productionRangeAction).mockResolvedValueOnce({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'x'});
        vi.mocked(productionRangeAction).mockRejectedValueOnce(new Error('network'));
        render(<ProductionRangeCalculator today={TODAY}/>);
        submit();
        await screen.findByTestId('production-range-total');
        submit();
        expect(await screen.findByRole('alert')).toHaveTextContent('คำนวณไม่สำเร็จ');
        expect(screen.queryByTestId('production-range-total')).not.toBeInTheDocument();
        expect(screen.getByRole('button', {name: 'คำนวณ'})).toBeEnabled();
        submit();
        await waitFor(() => expect(productionRangeAction).toHaveBeenCalledTimes(3));
        expect(await screen.findByRole('alert')).toHaveTextContent('คำนวณไม่สำเร็จ');
    });

    it('แก้ช่องวันที่หลังคำนวณ → ผลเดิมยังอยู่ และป้ายช่วงยังเป็นช่วงที่คำนวณ (จากคำตอบ)', async () => {
        vi.mocked(productionRangeAction).mockResolvedValueOnce(RESULT);
        render(<ProductionRangeCalculator today={TODAY}/>);
        submit();
        await screen.findByTestId('production-range-total');
        fireEvent.change(fromInput(), {target: {value: '2027-01-05'}});
        fireEvent.blur(fromInput());
        fireEvent.change(toInput(), {target: {value: '2027-01-06'}});
        fireEvent.blur(toInput());
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(screen.getByTestId('production-range-total')).toHaveTextContent('323');
        expect(screen.getByTestId('production-range-sub')).toHaveTextContent('23–29 ธ.ค. 2569');
    });
});
