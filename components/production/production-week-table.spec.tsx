// @vitest-environment jsdom
import {describe, it, expect, beforeAll, afterEach} from 'vitest';
import {render, screen, cleanup, fireEvent, within} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';
import {ProductionWeekTable} from './production-week-table';
import {ProductionDaySummary} from '@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator';
import {ProductionGroup} from '@/server/order/domain/services/productionSummary.service';

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});
afterEach(cleanup);

const FROM = '2026-12-23'; // พุธ
const group = (productId: string, productName: string, items: [string | null, string | null, number][]): ProductionGroup => ({
    productId, productName, totalBalls: items.reduce((sum, item) => sum + item[2], 0),
    items: items.map(([productAttributeId, attributeName, ballCount]) => ({productAttributeId, attributeName, ballCount})),
});
const iso = (offset: number) => {
    const date = new Date(`${FROM}T00:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
};
// groups ต่อ offset ของวัน — ยอดสัปดาห์รวมจากวันทั้งหมด (เหมือน invariant ของ orchestrator)
const build = (perDay: Record<number, { orders: number; groups: ProductionGroup[]; packs?: number; done?: number; donePacks?: number }>) => {
    const days: ProductionDaySummary[] = Array.from({length: 7}, (_, index) => {
        const entry = perDay[index] ?? {orders: 0, groups: []};
        return {date: iso(index), orderCount: entry.orders, totalBalls: entry.groups.reduce((sum, g) => sum + g.totalBalls, 0), packCount: perDay[index]?.packs ?? 0,
            doneOrderCount: perDay[index]?.done ?? 0, donePackCount: perDay[index]?.donePacks ?? 0, groups: entry.groups};
    });
    const merged = new Map<string, ProductionGroup>();
    for (const day of days) for (const g of day.groups) {
        const current = merged.get(g.productId);
        const items = new Map((current?.items ?? []).map((item) => [item.productAttributeId, {...item}]));
        for (const item of g.items) {
            const existing = items.get(item.productAttributeId);
            if (existing) existing.ballCount += item.ballCount; else items.set(item.productAttributeId, {...item});
        }
        merged.set(g.productId, {productId: g.productId, productName: g.productName, totalBalls: (current?.totalBalls ?? 0) + g.totalBalls, items: [...items.values()]});
    }
    const week = {orderCount: days.reduce((sum, d) => sum + d.orderCount, 0), packCount: days.reduce((sum, d) => sum + d.packCount, 0),
        doneOrderCount: days.reduce((sum, d) => sum + d.doneOrderCount, 0), donePackCount: days.reduce((sum, d) => sum + d.donePackCount, 0), totalBalls: days.reduce((sum, d) => sum + d.totalBalls, 0), groups: [...merged.values()]};
    return {days, week};
};

const KATI = (dark: number, plain = 0) => group('p-kati', 'แป้งกะทิ', [['a-dark', 'ดาร์กช็อก', dark], ...(plain ? [['a-plain', 'ไส้ครีม', plain] as [string, string, number]] : [])]);
const FLOUR = (balls: number) => group('p-plain', 'แป้งธรรมดา', [[null, null, balls]]);

type Dough = { productId: string; name: string };
// doughs ตั้งต้น = แป้งที่มีลูกในสัปดาห์ (เท่ากับพฤติกรรมเดิม) · เคสรอบ 5 ส่ง doughs จาก catalog เอง
const renderTable = (data: ReturnType<typeof build>, date = FROM, today = FROM, doughs?: Dough[]) =>
    render(<ProductionWeekTable days={data.days} week={data.week} doughs={doughs ?? data.week.groups.map((g) => ({productId: g.productId, name: g.productName}))}
                                date={date} today={today}/>);

// B7 รอบ 2 — ตารางแถว = วันส่ง (docs/feature/bakery/B7-production-week.md)
describe('ProductionWeekTable — B7', () => {
    const twoDoughs = () => build({
        1: {orders: 2, groups: [KATI(45, 5), FLOUR(8)], packs: 10},
        3: {orders: 1, groups: [KATI(20)], packs: 4},
    });

    it('2 แป้ง: คอลัมน์ วันส่ง | แป้ง×2 | รวม · ตัวเลขต่อแป้ง · แป้งที่ไม่มีในวันนั้นแสดง "–" · แถวรวม 7 วัน', () => {
        renderTable(twoDoughs());
        expect(screen.getAllByTestId('production-dough-header').map((el) => el.textContent)).toEqual(['แป้งกะทิ', 'แป้งธรรมดา']);
        const row = screen.getByTestId(`production-day-${iso(1)}`);
        expect(row).toHaveTextContent('พฤ. 24');
        expect(row).toHaveTextContent('10 แพ็ก');
        expect(within(row).getByTestId('production-cell-p-kati')).toHaveTextContent('50');
        expect(within(row).getByTestId('production-cell-p-plain')).toHaveTextContent('8');
        expect(within(row).getByTestId('production-row-total')).toHaveTextContent('58');
        expect(within(screen.getByTestId(`production-day-${iso(3)}`)).getByTestId('production-cell-p-plain')).toHaveTextContent('–');
        const week = screen.getByTestId('production-week-row');
        expect(week).toHaveTextContent('รวมสัปดาห์');
        expect(week).toHaveTextContent('14 แพ็ก');
        expect(within(week).getByTestId('production-cell-p-kati')).toHaveTextContent('70');
        expect(within(week).getByTestId('production-row-total')).toHaveTextContent('78');
    });

    it('แป้งเกิน 3 ตัว: ซ่อนคอลัมน์แป้ง เหลือ รวม', () => {
        const groups = ['a', 'b', 'c', 'd'].map((id, index) => group(`p-${id}`, `แป้ง ${id}`, [[null, null, 10 + index]]));
        renderTable(build({0: {orders: 1, groups}}));
        expect(screen.queryAllByTestId('production-dough-header')).toHaveLength(0);
        const row = screen.getByTestId(`production-day-${iso(0)}`);
        expect(within(row).queryByTestId('production-cell-p-a')).toBeNull();
        expect(within(row).getByTestId('production-row-total')).toHaveTextContent('46');
    });

    it('แป้ง 3 ตัวพอดียังแสดงคอลัมน์แป้ง', () => {
        const groups = ['a', 'b', 'c'].map((id) => group(`p-${id}`, `แป้ง ${id}`, [[null, null, 1]]));
        renderTable(build({0: {orders: 1, groups}}));
        expect(screen.getAllByTestId('production-dough-header')).toHaveLength(3);
    });

    it('ตัวเลข 4 หลักแสดงครบ', () => {
        renderTable(build({0: {orders: 9, groups: [KATI(1234)]}}));
        expect(within(screen.getByTestId(`production-day-${iso(0)}`)).getByTestId('production-row-total')).toHaveTextContent('1234');
    });

    it('วันว่าง: แถวจาง "ว่าง" ไม่ใช่ปุ่ม ไม่มี aria-expanded ไม่มีพื้นที่กาง', () => {
        renderTable(twoDoughs());
        const empty = screen.getByTestId(`production-day-${iso(2)}`);
        expect(empty).toHaveTextContent('ว่าง');
        expect(empty.tagName).not.toBe('BUTTON');
        expect(empty).not.toHaveAttribute('aria-expanded');
        expect(screen.queryByTestId(`production-detail-${iso(2)}`)).toBeNull();
        expect(screen.getAllByRole('button')).toHaveLength(3); // 2 วันที่มีออเดอร์ + แถวรวม
    });

    it('กดแถวกางไส้ของวันนั้น (แป้ง+ยอดรวมแป้ง แล้วไส้ "x ลูก") กดซ้ำปิด · กางหลายแถวพร้อมกันได้ · aria-controls ชี้พื้นที่กาง', () => {
        renderTable(twoDoughs(), iso(5), FROM); // date ไม่มีออเดอร์ → เปิดตั้งต้นวันแรกที่มีออเดอร์ (iso(1))
        const first = screen.getByTestId(`production-day-${iso(1)}`);
        const second = screen.getByTestId(`production-day-${iso(3)}`);
        const secondDetail = screen.getByTestId(`production-detail-${iso(3)}`);
        expect(second).toHaveAttribute('aria-expanded', 'false');
        expect(secondDetail).not.toBeVisible();
        expect(second).toHaveAttribute('aria-controls', secondDetail.id);
        fireEvent.click(second);
        expect(second).toHaveAttribute('aria-expanded', 'true');
        expect(secondDetail).toBeVisible();
        expect(secondDetail).toHaveTextContent('แป้งกะทิ');
        expect(secondDetail).toHaveTextContent('20 ลูก');
        expect(secondDetail).toHaveTextContent('ดาร์กช็อก');
        expect(secondDetail).not.toHaveTextContent('ไส้ครีม'); // ไส้ของวันอื่นไม่ปนมา
        const firstDetail = screen.getByTestId(`production-detail-${iso(1)}`);
        expect(first).toHaveAttribute('aria-expanded', 'true');
        expect(firstDetail).toBeVisible();
        expect(firstDetail).toHaveTextContent('ไส้ครีม');
        expect(firstDetail).toHaveTextContent('แป้งธรรมดา');
        fireEvent.click(second);
        expect(secondDetail).not.toBeVisible();
        expect(firstDetail).toBeVisible();
    });

    it('แถวรวม 7 วัน กางดูไส้รวมทั้งสัปดาห์ (ปิดเป็นค่าเริ่มต้น)', () => {
        renderTable(twoDoughs());
        const week = screen.getByTestId('production-week-row');
        const detail = screen.getByTestId('production-week-detail');
        expect(week).toHaveAttribute('aria-expanded', 'false');
        expect(detail).not.toBeVisible();
        fireEvent.click(week);
        expect(detail).toBeVisible();
        expect(detail).toHaveTextContent('70 ลูก'); // แป้งกะทิทั้งสัปดาห์
        expect(detail).toHaveTextContent('ดาร์กช็อก');
        expect(detail).toHaveTextContent('65 ลูก');
    });

    it('เปิดตั้งต้น: date ที่มีออเดอร์ → วันนั้น', () => {
        renderTable(twoDoughs(), iso(3));
        expect(screen.getByTestId(`production-day-${iso(3)}`)).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByTestId(`production-day-${iso(1)}`)).toHaveAttribute('aria-expanded', 'false');
    });

    it('เปิดตั้งต้น: date ไม่มีออเดอร์ (หรือไม่ได้ส่ง = วันนี้) → วันแรกที่มีออเดอร์', () => {
        renderTable(twoDoughs(), FROM);
        expect(screen.getByTestId(`production-day-${iso(1)}`)).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByTestId(`production-day-${iso(3)}`)).toHaveAttribute('aria-expanded', 'false');
        expect(screen.getByTestId('production-week-row')).toHaveAttribute('aria-expanded', 'false');
    });

    it('วันนี้มีป้าย "วันนี้" ในแถวของวันนี้เท่านั้น', () => {
        renderTable(build({0: {orders: 1, groups: [KATI(5)]}, 1: {orders: 1, groups: [KATI(5)]}}));
        expect(screen.getByTestId(`production-day-${iso(0)}`)).toHaveTextContent('วันนี้');
        expect(screen.getByTestId(`production-day-${iso(1)}`)).not.toHaveTextContent('วันนี้');
    });

    it('หน้าต่างว่างทั้งหมด (มีวันนี้): แถววันนี้ + แถวรวมวันว่างที่เหลือ + ข้อความ · ไม่มีปุ่ม', () => {
        renderTable(build({}));
        expect(screen.getByTestId(`production-day-${iso(0)}`)).toHaveTextContent('วันนี้');
        expect(screen.getByTestId(`production-empty-${iso(1)}_${iso(6)}`)).toHaveTextContent('ว่าง 6 วัน');
        expect(screen.getByTestId('production-week-empty')).toHaveTextContent('ไม่มีออเดอร์ส่งในสัปดาห์นี้');
        expect(screen.queryByTestId('production-week-row')).toBeNull();
        expect(screen.queryAllByRole('button')).toHaveLength(0);
    });

    it('หน้าต่างว่างทั้งหมด (ไม่มีวันนี้): แถวรวม 7 วัน + ข้อความ', () => {
        renderTable(build({}), FROM, '2026-12-01');
        expect(screen.getByTestId(`production-empty-${iso(0)}_${iso(6)}`)).toHaveTextContent('ว่าง 7 วัน');
        expect(screen.getByTestId('production-week-empty')).toBeInTheDocument();
    });

    it('วันว่างติดกัน ≥ 2 วันรวมเป็นแถวเดียว "ส. 26 – อ. 29" / "ว่าง 4 วัน" · วันว่างเดี่ยวคงแถวของตัวเอง', () => {
        renderTable(build({0: {orders: 1, groups: [KATI(5)]}, 2: {orders: 1, groups: [KATI(5)]}}));
        const merged = screen.getByTestId(`production-empty-${iso(3)}_${iso(6)}`);
        expect(merged).toHaveTextContent('ส. 26 – อ. 29');
        expect(merged).toHaveTextContent('ว่าง 4 วัน');
        for (let index = 3; index <= 6; index++) expect(screen.queryByTestId(`production-day-${iso(index)}`)).toBeNull();
        const single = screen.getByTestId(`production-day-${iso(1)}`);
        expect(single).toHaveTextContent('พฤ. 24');
        expect(single).toHaveTextContent('ว่าง');
        expect(single).not.toHaveTextContent('วัน');
    });

    it('วันนี้ที่ว่างไม่ถูกรวม: แถวของตัวเองพร้อมป้าย คั่นช่วงวันว่าง', () => {
        renderTable(build({0: {orders: 1, groups: [KATI(5)]}, 6: {orders: 1, groups: [KATI(5)]}}), FROM, iso(3));
        expect(screen.getByTestId(`production-day-${iso(3)}`)).toHaveTextContent('วันนี้');
        expect(screen.getByTestId(`production-empty-${iso(1)}_${iso(2)}`)).toHaveTextContent('ว่าง 2 วัน');
        expect(screen.getByTestId(`production-empty-${iso(4)}_${iso(5)}`)).toHaveTextContent('ว่าง 2 วัน');
    });

    it('แป้ง 1 ตัว: ไม่มีคอลัมน์แป้ง เหลือ วันส่ง | รวม (ลูก)', () => {
        renderTable(build({0: {orders: 1, groups: [KATI(30)]}}));
        expect(screen.queryAllByTestId('production-dough-header')).toHaveLength(0);
        const row = screen.getByTestId(`production-day-${iso(0)}`);
        expect(within(row).queryByTestId('production-cell-p-kati')).toBeNull();
        expect(within(row).getByTestId('production-row-total')).toHaveTextContent('30');
    });

    it('การ์ดตอนกาง: ตัวเลขกับหน่วย "ลูก" แยก span (ไม่มี HTML ในข้อความ)', () => {
        renderTable(twoDoughs(), iso(1));
        const detail = screen.getByTestId(`production-detail-${iso(1)}`);
        const unit = within(detail).getAllByText('ลูก')[0];
        expect(unit.tagName).toBe('SPAN');
        expect(unit.previousElementSibling?.textContent).toMatch(/^\d+$/);
    });

    it('จำนวนแพ็กจากข้อมูล: "10 แพ็ก" ใต้ชื่อวัน · แพ็ก 0 ไม่แสดงข้อความแพ็ก (ไม่ hard-code ชนิดแพ็ก)', () => {
        renderTable(build({1: {orders: 1, groups: [KATI(5)], packs: 10}, 2: {orders: 1, groups: [KATI(5)], packs: 0}}));
        expect(screen.getByTestId(`production-day-${iso(1)}`)).toHaveTextContent('10 แพ็ก');
        expect(screen.getByTestId(`production-day-${iso(2)}`)).not.toHaveTextContent('แพ็ก');
        expect(screen.getByTestId(`production-day-${iso(1)}`)).not.toHaveTextContent(/ถุง|กล่อง/);
    });

    it('ปุ่มของแถวมี aria-label ครบ (วันที่เต็ม + ยอด)', () => {
        renderTable(twoDoughs());
        expect(screen.getByTestId(`production-day-${iso(1)}`)).toHaveAttribute('aria-label', 'วันพฤหัสบดีที่ 24 ธันวาคม 2569 รวม 58 ลูก 10 แพ็ก 2 ออเดอร์');
    });

    // B7 รอบ 5 — คอลัมน์แป้งมาจาก doughs (ตาราง Product) ไม่ใช่แป้งที่มีออเดอร์
    describe('คอลัมน์จาก doughs (รอบ 5)', () => {
        const KATI_D = {productId: 'p-kati', name: 'แป้งกะทิ'};
        const THAI_D = {productId: 'p-thai', name: 'แป้งชาไทย'};

        it('2 แป้งในร้าน แต่มีออเดอร์แค่แป้งเดียว → หัวครบ 2 คอลัมน์ · แป้งที่ไม่มีลูกแสดง "–" ทั้งแถววันและแถวรวม 7 วัน', () => {
            renderTable(build({1: {orders: 1, groups: [KATI(12)]}}), FROM, FROM, [KATI_D, THAI_D]);
            const headers = screen.getAllByTestId('production-dough-header');
            expect(headers.map((el) => el.textContent)).toEqual(['แป้งกะทิ', 'แป้งชาไทย']);
            expect(headers[1]).toHaveAttribute('title', 'แป้งชาไทย');
            const row = screen.getByTestId(`production-day-${iso(1)}`);
            expect(within(row).getByTestId('production-cell-p-kati')).toHaveTextContent('12');
            expect(within(row).getByTestId('production-cell-p-thai')).toHaveTextContent('–');
            expect(within(screen.getByTestId('production-week-row')).getByTestId('production-cell-p-thai')).toHaveTextContent('–');
        });

        it('การ์ดที่กางยังแสดงเฉพาะแป้งที่มีลูก', () => {
            renderTable(build({1: {orders: 1, groups: [KATI(12)]}}), iso(1), FROM, [KATI_D, THAI_D]);
            const detail = screen.getByTestId(`production-detail-${iso(1)}`);
            expect(detail).toHaveTextContent('แป้งกะทิ');
            expect(detail).not.toHaveTextContent('แป้งชาไทย');
        });

        it('1 แป้งในร้าน → แสดงแค่ รวม (แม้มีออเดอร์) · 4 แป้งในร้าน (มีออเดอร์แค่ 2) → แสดงแค่ รวม', () => {
            const data = build({1: {orders: 1, groups: [KATI(12), FLOUR(3)]}});
            const {unmount} = renderTable(data, FROM, FROM, [KATI_D]);
            expect(screen.queryAllByTestId('production-dough-header')).toHaveLength(0);
            unmount();
            renderTable(data, FROM, FROM, [KATI_D, THAI_D, {productId: 'p-plain', name: 'แป้งธรรมดา'}, {productId: 'p-x', name: 'แป้ง X'}]);
            expect(screen.queryAllByTestId('production-dough-header')).toHaveLength(0);
            expect(within(screen.getByTestId(`production-day-${iso(1)}`)).getByTestId('production-row-total')).toHaveTextContent('15');
        });

        it('หน้าต่างว่างทั้งหมด → หัวคอลัมน์แป้งยังอยู่ (2–3 แป้ง)', () => {
            renderTable(build({}), FROM, FROM, [KATI_D, THAI_D]);
            expect(screen.getAllByTestId('production-dough-header')).toHaveLength(2);
        });

        it('หัวคอลัมน์แป้ง: ไม่เกิน 2 บรรทัด ตัดคำได้ ชิดขวา', () => {
            renderTable(build({}), FROM, FROM, [KATI_D, THAI_D]);
            expect(screen.getAllByTestId('production-dough-header')[1].className).toEqual(expect.stringContaining('line-clamp-2'));
        });
    });

    // B7 รอบ 6 — วันที่ผ่านมาแล้ว / ออเดอร์ที่เสร็จแล้ว (แสดงอย่างเดียว)
    describe('เลยกำหนด + เสร็จแล้ว (รอบ 6)', () => {
        const TODAY = iso(3);

        it('วันที่ผ่านมาแล้วที่ยังค้าง: สีเลยกำหนดทั้งบล็อก + ป้าย "เลยกำหนด" + aria-label บอกเลยกำหนด · วันนี้/อนาคตไม่มีป้าย', () => {
            renderTable(build({1: {orders: 1, groups: [KATI(8)]}, 4: {orders: 1, groups: [KATI(5)]}}), TODAY, TODAY);
            const past = screen.getByTestId(`production-day-${iso(1)}`);
            expect(past).toHaveTextContent('เลยกำหนด');
            expect(past.getAttribute('aria-label')).toContain('เลยกำหนด');
            expect(past.parentElement?.className).toContain('bg-production-overdue');
            expect(past.parentElement?.className).toContain('border-production-overdue-bar');
            fireEvent.click(past);
            expect(past.parentElement?.className).toContain('bg-production-overdue'); // เปิดแล้วพื้นเดิม
            const future = screen.getByTestId(`production-day-${iso(4)}`);
            expect(future).not.toHaveTextContent('เลยกำหนด');
            expect(future.parentElement?.className).not.toContain('bg-production-overdue');
        });

        it('วันที่ผ่านมาแล้วที่ไม่มีค้างและไม่มีเสร็จ: "ว่าง" (ไม่ใช่ "ไม่มีค้าง") รวมกันได้ แต่ไม่รวมกับอนาคต', () => {
            renderTable(build({}), TODAY, TODAY);
            expect(screen.getByTestId(`production-empty-${iso(0)}_${iso(2)}`)).toHaveTextContent('ว่าง 3 วัน');
            expect(screen.getByTestId(`production-day-${iso(3)}`)).toHaveTextContent('วันนี้');
            expect(screen.getByTestId(`production-empty-${iso(4)}_${iso(6)}`)).toHaveTextContent('ว่าง 3 วัน');
            expect(screen.queryByText(/ไม่มีค้าง/)).toBeNull();
        });

        it('ไม่มีค้างแต่มีเสร็จแล้ว: แถวบาง "✓ เสร็จแล้ว x แพ็ก" ไม่ใช่ปุ่ม ไม่รวมกับวันว่าง · วันนี้คงป้าย', () => {
            renderTable(build({1: {orders: 0, groups: [], done: 2, donePacks: 6}, 3: {orders: 0, groups: [], done: 1, donePacks: 2}}), TODAY, TODAY);
            const done = screen.getByTestId(`production-day-${iso(1)}`);
            expect(done).toHaveTextContent('✓ เสร็จแล้ว 6 แพ็ก');
            expect(done.tagName).not.toBe('BUTTON');
            expect(screen.getByTestId(`production-day-${iso(0)}`)).toHaveTextContent('ว่าง'); // จันทร์ว่างเดี่ยว ไม่รวมกับวันที่เสร็จแล้ว
            const today = screen.getByTestId(`production-day-${iso(3)}`);
            expect(today).toHaveTextContent('วันนี้');
            expect(today).toHaveTextContent('✓ เสร็จแล้ว 2 แพ็ก');
        });

        it('มีทั้งค้างและเสร็จแล้ว: "เหลือ x แพ็ก · เสร็จแล้ว y" + aria-label นับออเดอร์ที่เสร็จ · แถวรวมสัปดาห์ใช้ข้อความเดียวกัน', () => {
            renderTable(build({4: {orders: 2, groups: [KATI(20)], packs: 10, done: 1, donePacks: 3}}), TODAY, TODAY);
            const row = screen.getByTestId(`production-day-${iso(4)}`);
            expect(row).toHaveTextContent('เหลือ 10 แพ็ก · เสร็จแล้ว 3');
            expect(row.getAttribute('aria-label')).toContain('เสร็จแล้ว 1 ออเดอร์');
            expect(screen.getByTestId('production-week-row')).toHaveTextContent('เหลือ 10 แพ็ก · เสร็จแล้ว 3');
        });

        it('ไม่มีค้างทั้งสัปดาห์แต่มีเสร็จแล้ว → "ทำเสร็จหมดแล้วในสัปดาห์นี้" (ไม่บอกว่าไม่มีออเดอร์)', () => {
            renderTable(build({2: {orders: 0, groups: [], done: 3, donePacks: 9}}), TODAY, TODAY);
            expect(screen.getByTestId('production-week-empty')).toHaveTextContent('ทำเสร็จหมดแล้วในสัปดาห์นี้');
            expect(screen.queryByText(/ไม่มีออเดอร์/)).toBeNull();
        });

        it('เปิดตั้งต้น: date ไม่มีค้าง → วันแรกตั้งแต่วันนี้ที่มีค้าง (ข้ามวันที่ผ่านมาแล้ว)', () => {
            renderTable(build({0: {orders: 1, groups: [KATI(5)]}, 5: {orders: 1, groups: [KATI(5)]}}), TODAY, TODAY);
            expect(screen.getByTestId(`production-day-${iso(5)}`)).toHaveAttribute('aria-expanded', 'true');
            expect(screen.getByTestId(`production-day-${iso(0)}`)).toHaveAttribute('aria-expanded', 'false');
        });
    });

    // B7 รอบ 7 — ข้อความแพ็กเป็นบรรทัดที่สองเต็มความกว้างของแถว (ไม่อัดในคอลัมน์วัน)
    describe('บรรทัดที่สอง (รอบ 7)', () => {
        const TODAY = iso(3);

        it('ข้อความแพ็กอยู่บรรทัดที่สอง col-span-full แยกจากชื่อวัน · ชื่อวันไม่ตัดบรรทัด', () => {
            renderTable(build({4: {orders: 1, groups: [KATI(5)], packs: 1, done: 3, donePacks: 36}}), TODAY, TODAY);
            const row = screen.getByTestId(`production-day-${iso(4)}`);
            const sub = within(row).getByTestId('production-row-sub');
            expect(sub).toHaveTextContent('เหลือ 1 แพ็ก · เสร็จแล้ว 36');
            expect(sub.className).toContain('col-span-full');
            const label = within(row).getByTestId('production-row-label');
            expect(label).not.toHaveTextContent('แพ็ก');
            expect(label.className).toContain('whitespace-nowrap');
        });

        it('ป้าย "เลยกำหนด" อยู่ต้นบรรทัดที่สอง ก่อนข้อความแพ็ก · "วันนี้" อยู่ข้างชื่อวัน', () => {
            renderTable(build({1: {orders: 1, groups: [KATI(5)], packs: 2}, 3: {orders: 1, groups: [KATI(5)], packs: 4}}), TODAY, TODAY);
            const past = screen.getByTestId(`production-day-${iso(1)}`);
            expect(within(past).getByTestId('production-row-label')).not.toHaveTextContent('เลยกำหนด');
            expect(within(past).getByTestId('production-row-sub').textContent).toMatch(/^เลยกำหนด.*2 แพ็ก$/);
            const today = screen.getByTestId(`production-day-${iso(3)}`);
            expect(within(today).getByTestId('production-row-label')).toHaveTextContent('วันนี้');
        });

        it('มีป้ายแต่ไม่มีแพ็ก → ยังมีบรรทัดที่สอง · ไม่มีทั้งสอง → ไม่มีบรรทัดที่สอง', () => {
            renderTable(build({1: {orders: 1, groups: [KATI(5)]}, 4: {orders: 1, groups: [KATI(5)]}}), TODAY, TODAY);
            expect(within(screen.getByTestId(`production-day-${iso(1)}`)).getByTestId('production-row-sub')).toHaveTextContent('เลยกำหนด');
            expect(within(screen.getByTestId(`production-day-${iso(4)}`)).queryByTestId('production-row-sub')).toBeNull();
        });

        it('แถวรวมสัปดาห์: ชื่อ "รวมสัปดาห์" ไม่ตัดบรรทัด · ข้อความแพ็กบรรทัดที่สอง', () => {
            renderTable(build({4: {orders: 1, groups: [KATI(5)], packs: 3}}), TODAY, TODAY);
            const week = screen.getByTestId('production-week-row');
            expect(within(week).getByTestId('production-row-label')).toHaveTextContent('รวมสัปดาห์');
            expect(within(week).getByTestId('production-row-label').className).toContain('whitespace-nowrap');
            expect(within(week).getByTestId('production-row-sub')).toHaveTextContent('3 แพ็ก');
        });
    });
});
