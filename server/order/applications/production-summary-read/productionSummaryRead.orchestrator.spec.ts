import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductionSummaryReadOrchestrator} from './productionSummaryRead.orchestrator';
import {IOrderProductionRepository, ProductionWindowData} from '@/server/order/domain/repositories/orderProduction.repository';
import {ProductionItemRow} from '@/server/order/domain/services/productionSummary.service';
import {ICatalogOrderOptionsRepository} from '@/server/order/domain/contracts/catalogOrderOptions.repository';

// B5 (กติกา 1, 2, 6, 9) + B7 (docs/feature/bakery/B7-production-week.md) — วัน/สัปดาห์/later คำนวณจากแถวชุดเดียวกัน · รอบ 2: รายละเอียดอยู่ใน days[].groups, overdue ตามหน้าต่างที่มีวันนี้
const NOW = new Date('2026-12-20T18:30:00Z'); // = 21 ธ.ค. 01:30 เวลาไทย
const TODAY = '2026-12-21';
const makeRepo = (): IOrderProductionRepository => ({readPendingWindow: vi.fn(), readDoneWindow: vi.fn(), sumPendingItems: vi.fn(), countPendingOrders: vi.fn()});
const item = (ballCount: number, dueOn = '2026-12-24', productId = 'p-kati', attr = 'a-dark'): ProductionWindowData['items'][number] => ({
    productId, productAttributeId: attr, productName: productId === 'p-kati' ? 'แป้งกะทิ' : 'แป้งธรรมดา', attributeName: 'ดาร์กช็อก', ballCount, latestAt: NOW, dueOn,
});
const plainRow = (ballCount: number): ProductionItemRow => ({
    productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount, latestAt: NOW,
});
const order = (id: string, dueOn: string) => ({id, dueOn});
const product = (id: string, name: string) => ({id, name, isActive: true, attributes: []});
const makeCatalog = (): ICatalogOrderOptionsRepository => ({
    listOrderOptions: vi.fn().mockResolvedValue({products: [product('p-plain', 'แป้งธรรมดา'), product('p-kati', 'แป้งกะทิ')], packTypes: [], presets: []}),
});
const pack = (dueOn: string, quantity: number) => ({dueOn, quantity});

describe('ProductionSummaryReadOrchestrator — B5/B7', () => {
    let repo: IOrderProductionRepository;
    let catalog: ICatalogOrderOptionsRepository;
    let orchestrator: ProductionSummaryReadOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        catalog = makeCatalog();
        orchestrator = new ProductionSummaryReadOrchestrator(repo, catalog, () => NOW);
        vi.mocked(repo.readPendingWindow).mockResolvedValue({orders: [], items: [], packs: []});
        vi.mocked(repo.readDoneWindow).mockResolvedValue({orders: [], packs: []});
        vi.mocked(repo.sumPendingItems).mockResolvedValue([]);
        vi.mocked(repo.countPendingOrders).mockResolvedValue(0);
    });

    describe('Rule A: หน้าต่าง = สัปดาห์ปฏิทินจันทร์–อาทิตย์ (NOW = จันทร์ 21 ธ.ค.)', () => {
        it('ไม่ส่งวันที่ → หน้าต่างวันนี้..+6 อ่านด้วย query หน้าต่างเดียว', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(result.window).toEqual({from: '2026-12-21', to: '2026-12-27'});
            expect(repo.readPendingWindow).toHaveBeenCalledTimes(1);
            expect(repo.readPendingWindow).toHaveBeenCalledWith('ws-1', '2026-12-21', '2026-12-27');
        });

        it('อาทิตย์ 27 → สัปดาห์เดิม · จันทร์ 28 → สัปดาห์ถัดไป · อาทิตย์ 20 → สัปดาห์ก่อน', async () => {
            expect((await orchestrator.execute({workSpaceId: 'ws-1', date: '2026-12-27'})).window).toEqual({from: '2026-12-21', to: '2026-12-27'});
            expect((await orchestrator.execute({workSpaceId: 'ws-1', date: '2026-12-28'})).window).toEqual({from: '2026-12-28', to: '2027-01-03'});
            expect((await orchestrator.execute({workSpaceId: 'ws-1', date: '2026-12-20'})).window).toEqual({from: '2026-12-14', to: '2026-12-20'});
        });

        it('Rule F (B5-9): ไม่ส่ง/ผิดรูปแบบ/ไม่มีจริง/นอก 2000–2099 → วันนี้', async () => {
            for (const date of [undefined, '', '24-12-2026', '2026-02-30', 'x', '1999-12-31', '2100-01-01', '0002-12-24', '9999-12-31']) {
                const result = await orchestrator.execute({workSpaceId: 'ws-1', date});
                expect(result.date).toBe(TODAY);
                expect(result.window.from).toBe(TODAY);
            }
        });
    });

    describe('Rule B/C/D: days · week · วันที่เลือกมาจากแถวชุดเดียวกัน', () => {
        beforeEach(() => {
            vi.mocked(repo.readPendingWindow).mockResolvedValue({
                orders: [order('o1', '2026-12-21'), order('o2', '2026-12-24'), order('o3', '2026-12-24'), order('o4', '2026-12-27')],
                items: [item(10, '2026-12-21'), item(30, '2026-12-24'), item(15, '2026-12-24'), item(8, '2026-12-24', 'p-plain', 'a-x'), item(4, '2026-12-27')],
                packs: [pack('2026-12-21', 1), pack('2026-12-24', 3), pack('2026-12-24', 7), pack('2026-12-27', 2)],
            });
        });

        it('days = 7 รายการเสมอ รวมวันว่าง (orderCount 0 / totalBalls 0) เรียงจาก from', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(result.days.map(({date, orderCount, totalBalls}) => ({date, orderCount, totalBalls}))).toEqual([
                {date: '2026-12-21', orderCount: 1, totalBalls: 10},
                {date: '2026-12-22', orderCount: 0, totalBalls: 0},
                {date: '2026-12-23', orderCount: 0, totalBalls: 0},
                {date: '2026-12-24', orderCount: 2, totalBalls: 53},
                {date: '2026-12-25', orderCount: 0, totalBalls: 0},
                {date: '2026-12-26', orderCount: 0, totalBalls: 0},
                {date: '2026-12-27', orderCount: 1, totalBalls: 4},
            ]);
            expect(result.days.filter((day) => day.orderCount === 0).every((day) => day.groups.length === 0)).toBe(true);
        });

        it('ไม่มีออเดอร์เลย → ยังได้ 7 วัน ยอด 0 ทุกวัน', async () => {
            vi.mocked(repo.readPendingWindow).mockResolvedValue({orders: [], items: [], packs: []});
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(result.days).toHaveLength(7);
            expect(result.days.every((day) => day.orderCount === 0 && day.totalBalls === 0)).toBe(true);
            expect(result.week).toEqual({orderCount: 0, totalBalls: 0, packCount: 0, doneOrderCount: 0, donePackCount: 0, groups: []});
        });

        it('Rule P: packCount ต่อวัน = ผลรวมแพ็กของวันนั้น (หลายออเดอร์/หลายชนิดรวมกัน) · ไม่มีแพ็ก = 0 · สัปดาห์ = ผลรวมของวัน', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(result.days.map((day) => day.packCount)).toEqual([1, 0, 0, 10, 0, 0, 2]);
            expect(result.week.packCount).toBe(13);
            expect(result.week.packCount).toBe(result.days.reduce((sum, day) => sum + day.packCount, 0));
        });

        it('Rule P: หน้าต่างว่าง → packCount 0 ทุกวันและสัปดาห์', async () => {
            vi.mocked(repo.readPendingWindow).mockResolvedValue({orders: [], items: [], packs: []});
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(result.days.every((day) => day.packCount === 0)).toBe(true);
            expect(result.week.packCount).toBe(0);
        });

        it('Rule C: ยอดสัปดาห์ = ผลรวมของ 7 วัน (ลูก + ออเดอร์) และรวมกลุ่มต่อแป้ง/ไส้', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(result.week.totalBalls).toBe(result.days.reduce((sum, day) => sum + day.totalBalls, 0));
            expect(result.week.orderCount).toBe(result.days.reduce((sum, day) => sum + day.orderCount, 0));
            expect(result.week.totalBalls).toBe(67);
            expect(result.week.orderCount).toBe(4);
            const kati = result.week.groups.find((group) => group.productId === 'p-kati');
            expect(kati?.totalBalls).toBe(59);
        });

        it('Rule D: days[].groups = ยอดต่อแป้ง/ไส้ของวันนั้น และผลรวมของวัน = ยอดสัปดาห์ (รวมและต่อแป้ง)', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1', date: '2026-12-24'});
            const day = result.days.find((d) => d.date === '2026-12-24');
            expect(day?.groups.map((group) => [group.productId, group.totalBalls]).sort()).toEqual([['p-kati', 45], ['p-plain', 8]]);
            expect(day?.groups.find((group) => group.productId === 'p-kati')?.items[0].ballCount).toBe(45);
            const perDough: Record<string, number> = {};
            for (const d of result.days) for (const group of d.groups) perDough[group.productId] = (perDough[group.productId] ?? 0) + group.totalBalls;
            expect(perDough).toEqual(Object.fromEntries(result.week.groups.map((group) => [group.productId, group.totalBalls])));
            expect(result.days.reduce((sum, d) => sum + d.groups.reduce((x, g) => x + g.totalBalls, 0), 0)).toBe(result.week.totalBalls);
        });

        it('ไม่มี query แยกต่อวัน (หน้าต่างเดียว) · ไม่ส่ง groups/totalBalls/orderCount ระดับบนอีก', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1', date: '2026-12-24'});
            expect(repo.readPendingWindow).toHaveBeenCalledTimes(1);
            expect(result.date).toBe('2026-12-24');
            expect(result).not.toHaveProperty('groups');
            expect(result).not.toHaveProperty('totalBalls');
            expect(result).not.toHaveProperty('orderCount');
        });
    });

    describe('Rule E: later = ค้างวันส่งหลังวันสุดท้ายของหน้าต่าง', () => {
        it('ไม่มี → null', async () => {
            expect((await orchestrator.execute({workSpaceId: 'ws-1'})).later).toBeNull();
            expect(repo.countPendingOrders).toHaveBeenCalledWith('ws-1', {after: '2026-12-27'});
        });

        it('มี → จำนวนออเดอร์และลูกรวม', async () => {
            vi.mocked(repo.countPendingOrders).mockImplementation(async (_ws, due) => ('after' in due ? 3 : 0));
            vi.mocked(repo.sumPendingItems).mockImplementation(async (_ws, due) => ('after' in due ? [plainRow(20), {...plainRow(5), productAttributeId: 'a-x'}] : []));
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(repo.sumPendingItems).toHaveBeenCalledWith('ws-1', {after: '2026-12-27'});
            expect(result.later).toEqual({orderCount: 3, totalBalls: 25});
        });
    });

    describe('Rule F: overdue แสดงเมื่อหน้าต่างมีวันนี้ (ทุกวันในหน้าต่างนั้น) · อ่านเฉพาะก่อน from', () => {
        const withOverdue = () => {
            vi.mocked(repo.countPendingOrders).mockImplementation(async (_ws, due) => ('before' in due ? 2 : 0));
            vi.mocked(repo.sumPendingItems).mockImplementation(async (_ws, due) => ('before' in due ? [plainRow(20)] : []));
        };

        it.each([TODAY, '2026-12-24', '2026-12-27'])('ดูวัน %s (อยู่ในหน้าต่างวันนี้) → overdue พร้อมยอด', async (date) => {
            withOverdue();
            const result = await orchestrator.execute({workSpaceId: 'ws-1', date});
            expect(repo.sumPendingItems).toHaveBeenCalledWith('ws-1', {before: TODAY});
            expect(result.overdue).toMatchObject({orderCount: 2, totalBalls: 20});
        });

        it.each(['2026-12-28', '2026-12-20'])('ดูวัน %s (หน้าต่างอื่น) → overdue = null และไม่อ่านเลยกำหนด', async (date) => {
            withOverdue();
            const result = await orchestrator.execute({workSpaceId: 'ws-1', date});
            expect(result.overdue).toBeNull();
            expect(repo.sumPendingItems).not.toHaveBeenCalledWith('ws-1', {before: expect.anything()});
            expect(repo.countPendingOrders).not.toHaveBeenCalledWith('ws-1', {before: expect.anything()});
        });

        it('หน้าต่างมีวันนี้แต่ไม่มีเลยกำหนด → null', async () => {
            expect((await orchestrator.execute({workSpaceId: 'ws-1', date: TODAY})).overdue).toBeNull();
        });
    });
    describe('B7 รอบ 5: doughs มาจาก catalog (Product)', () => {
        it('หน้าต่างว่าง → ยังได้ doughs = แป้งที่เปิดอยู่ตามลำดับ catalog (อ่าน catalog ของร้านนี้)', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(catalog.listOrderOptions).toHaveBeenCalledWith('ws-1');
            expect(result.doughs).toEqual([{productId: 'p-plain', name: 'แป้งธรรมดา'}, {productId: 'p-kati', name: 'แป้งกะทิ'}]);
        });

        it('groups ของวัน/สัปดาห์เรียงตาม doughs และใช้ชื่อเดียวกับหัวคอลัมน์ · แป้งนอก catalog ต่อท้าย · ผลรวมตาม doughs = ยอดรวม', async () => {
            vi.mocked(repo.readPendingWindow).mockResolvedValue({
                orders: [order('o1', '2026-12-24')],
                items: [item(10, '2026-12-24'), {...item(4, '2026-12-24', 'p-plain', 'a-x'), productName: 'ชื่อเก่า'}, {...item(3, '2026-12-24', 'p-gone', 'a-y'), productName: 'แป้งลบแล้ว'}],
                packs: [],
            });
            const result = await orchestrator.execute({workSpaceId: 'ws-1'});
            expect(result.doughs.map((dough) => dough.productId)).toEqual(['p-plain', 'p-kati', 'p-gone']);
            const day = result.days.find((d) => d.date === '2026-12-24');
            expect(day?.groups.map((group) => [group.productId, group.productName])).toEqual([['p-plain', 'แป้งธรรมดา'], ['p-kati', 'แป้งกะทิ'], ['p-gone', 'แป้งลบแล้ว']]);
            expect(result.week.groups.map((group) => group.productId)).toEqual(['p-plain', 'p-kati', 'p-gone']);
            for (const entry of [...result.days, result.week]) {
                const sum = result.doughs.reduce((total, dough) => total + (entry.groups.find((group) => group.productId === dough.productId)?.totalBalls ?? 0), 0);
                expect(sum).toBe(entry.totalBalls);
            }
        });
    });
    // B7 รอบ 6 — วันนี้ = พุธ 23 ธ.ค. → สัปดาห์ 21–27 มีวันจันทร์/อังคารที่ผ่านมาแล้ว
    describe('B7 รอบ 6: สัปดาห์ปฏิทิน + ไม่นับซ้ำ + ออเดอร์ที่เสร็จแล้ว (NOW = พุธ 23 ธ.ค.)', () => {
        const WED = new Date('2026-12-23T03:00:00Z');
        const WED_TODAY = '2026-12-23';
        let wed: ProductionSummaryReadOrchestrator;
        beforeEach(() => {
            wed = new ProductionSummaryReadOrchestrator(repo, catalog, () => WED);
        });

        it('ไม่ส่งวันที่ → จันทร์–อาทิตย์ของสัปดาห์นี้ (เห็นจันทร์/อังคารที่ผ่านมา)', async () => {
            const result = await wed.execute({workSpaceId: 'ws-1'});
            expect(result.date).toBe(WED_TODAY);
            expect(result.window).toEqual({from: '2026-12-21', to: '2026-12-27'});
            expect(result.days[0].date).toBe('2026-12-21');
        });

        it('overdue อ่านเฉพาะวันส่งก่อน from (สัปดาห์ก่อน) — ค้างในสัปดาห์นี้อยู่ในแถวของตาราง', async () => {
            vi.mocked(repo.countPendingOrders).mockImplementation(async (_ws, due) => ('before' in due ? 1 : 0));
            vi.mocked(repo.sumPendingItems).mockImplementation(async (_ws, due) => ('before' in due ? [plainRow(7)] : []));
            const result = await wed.execute({workSpaceId: 'ws-1', date: '2026-12-26'});
            expect(repo.countPendingOrders).toHaveBeenCalledWith('ws-1', {before: '2026-12-21'});
            expect(repo.sumPendingItems).toHaveBeenCalledWith('ws-1', {before: '2026-12-21'});
            expect(repo.countPendingOrders).not.toHaveBeenCalledWith('ws-1', {before: WED_TODAY});
            expect(result.overdue).toMatchObject({orderCount: 1, totalBalls: 7});
        });

        it('สัปดาห์ที่ไม่มีวันนี้ (ก่อน/ถัดไป) → overdue = null', async () => {
            vi.mocked(repo.countPendingOrders).mockResolvedValue(5);
            expect((await wed.execute({workSpaceId: 'ws-1', date: '2026-12-28'})).overdue).toBeNull();
            expect((await wed.execute({workSpaceId: 'ws-1', date: '2026-12-20'})).overdue).toBeNull();
        });

        it('ออเดอร์เสร็จแล้ว: doneOrderCount/donePackCount ต่อวันและสัปดาห์ · ไม่ปนยอดลูก/แพ็กค้าง', async () => {
            vi.mocked(repo.readPendingWindow).mockResolvedValue({orders: [order('o1', '2026-12-22')], items: [item(10, '2026-12-22')], packs: [pack('2026-12-22', 2)]});
            vi.mocked(repo.readDoneWindow).mockResolvedValue({
                orders: [order('d1', '2026-12-22'), order('d2', '2026-12-21'), order('d3', '2026-12-21')],
                packs: [pack('2026-12-22', 3), pack('2026-12-21', 1), pack('2026-12-21', 4)],
            });
            const result = await wed.execute({workSpaceId: 'ws-1'});
            expect(repo.readDoneWindow).toHaveBeenCalledWith('ws-1', '2026-12-21', '2026-12-27');
            const [mon, tue] = result.days;
            expect(mon).toMatchObject({orderCount: 0, totalBalls: 0, packCount: 0, doneOrderCount: 2, donePackCount: 5});
            expect(tue).toMatchObject({orderCount: 1, totalBalls: 10, packCount: 2, doneOrderCount: 1, donePackCount: 3});
            expect(result.week).toMatchObject({orderCount: 1, totalBalls: 10, packCount: 2, doneOrderCount: 3, donePackCount: 8});
        });
    });

    // INVARIANT (สัปดาห์ปัจจุบัน): overdue + week + later = ออเดอร์ค้างทั้งหมด (ออเดอร์และลูก) · DONE/CANCELLED ไม่นับ
    describe('INVARIANT: overdue + week + later = PENDING ทั้งหมด (fake repository ในหน่วยความจำ)', () => {
        type FakeOrder = { id: string; dueOn: string; status: 'PENDING' | 'DONE' | 'CANCELLED'; balls: number; packs: number };
        const rowOf = (o: FakeOrder): ProductionItemRow => ({...plainRow(o.balls), productName: 'แป้งกะทิ'});
        const fakeRepo = (orders: FakeOrder[]): IOrderProductionRepository => {
            const pending = () => orders.filter((o) => o.status === 'PENDING');
            const match = (o: FakeOrder, due: { before: string } | { after: string }) => ('before' in due ? o.dueOn < due.before : o.dueOn > due.after);
            const inRange = (o: FakeOrder, from: string, to: string) => o.dueOn >= from && o.dueOn <= to;
            return {
                readPendingWindow: async (_ws, from, to) => {
                    const list = pending().filter((o) => inRange(o, from, to));
                    return {orders: list.map(({id, dueOn}) => ({id, dueOn})), items: list.map((o) => ({...rowOf(o), dueOn: o.dueOn})), packs: list.map((o) => ({dueOn: o.dueOn, quantity: o.packs}))};
                },
                readDoneWindow: async (_ws, from, to) => {
                    const list = orders.filter((o) => o.status === 'DONE' && inRange(o, from, to));
                    return {orders: list.map(({id, dueOn}) => ({id, dueOn})), packs: list.map((o) => ({dueOn: o.dueOn, quantity: o.packs}))};
                },
                sumPendingItems: async (_ws, due) => pending().filter((o) => match(o, due)).map(rowOf),
                countPendingOrders: async (_ws, due) => pending().filter((o) => match(o, due)).length,
            };
        };
        const WED = () => new Date('2026-12-23T03:00:00Z');
        const orders: FakeOrder[] = [
            {id: 'old', dueOn: '2026-12-18', status: 'PENDING', balls: 4, packs: 1},   // สัปดาห์ก่อน → overdue
            {id: 'mon', dueOn: '2026-12-21', status: 'PENDING', balls: 6, packs: 1},   // เลยกำหนดแต่อยู่ในสัปดาห์นี้ → แถวตาราง
            {id: 'wed', dueOn: '2026-12-23', status: 'PENDING', balls: 10, packs: 2},
            {id: 'sun', dueOn: '2026-12-27', status: 'PENDING', balls: 3, packs: 1},
            {id: 'next', dueOn: '2026-12-30', status: 'PENDING', balls: 20, packs: 2}, // later
            {id: 'done', dueOn: '2026-12-22', status: 'DONE', balls: 50, packs: 5},
            {id: 'gone', dueOn: '2026-12-24', status: 'CANCELLED', balls: 70, packs: 7},
        ];
        const check = async (list: FakeOrder[]) => {
            const result = await new ProductionSummaryReadOrchestrator(fakeRepo(list), catalog, WED).execute({workSpaceId: 'ws-1'});
            const pending = list.filter((o) => o.status === 'PENDING');
            const orderTotal = (result.overdue?.orderCount ?? 0) + result.week.orderCount + (result.later?.orderCount ?? 0);
            const ballTotal = (result.overdue?.totalBalls ?? 0) + result.week.totalBalls + (result.later?.totalBalls ?? 0);
            expect(orderTotal).toBe(pending.length);
            expect(ballTotal).toBe(pending.reduce((sum, o) => sum + o.balls, 0));
            return result;
        };

        it('ทุกออเดอร์ค้างถูกนับครั้งเดียว · ค้างของจันทร์ (ผ่านมาแล้ว) อยู่ในแถว ไม่อยู่ใน overdue · DONE/CANCELLED ไม่นับ', async () => {
            const result = await check(orders);
            expect(result.overdue).toMatchObject({orderCount: 1, totalBalls: 4});
            expect(result.days[0]).toMatchObject({orderCount: 1, totalBalls: 6});
            expect(result.week).toMatchObject({orderCount: 3, totalBalls: 19, doneOrderCount: 1, donePackCount: 5});
            expect(result.later).toEqual({orderCount: 1, totalBalls: 20});
        });

        it('ทำเสร็จหมดในวันนั้น → ยอดของวันเป็น 0 แต่เห็นว่าเสร็จแล้ว · ย้อนเป็นค้าง (DONE → PENDING) → กลับเข้ายอด', async () => {
            const allDone = orders.map((o) => (o.id === 'wed' ? {...o, status: 'DONE' as const} : o));
            const doneResult = await check(allDone);
            expect(doneResult.days[2]).toMatchObject({orderCount: 0, totalBalls: 0, packCount: 0, doneOrderCount: 1, donePackCount: 2});
            const reopened = allDone.map((o) => (o.id === 'done' ? {...o, status: 'PENDING' as const} : o));
            const reopenedResult = await check(reopened);
            expect(reopenedResult.days[1]).toMatchObject({orderCount: 1, totalBalls: 50, packCount: 5, doneOrderCount: 0});
        });
    });
});
