import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductionRangeReadOrchestrator} from './productionRangeRead.orchestrator';
import {ProductionSummaryReadOrchestrator} from '@/server/order/applications/production-summary-read/productionSummaryRead.orchestrator';
import {IOrderProductionRepository, ProductionWindowData} from '@/server/order/domain/repositories/orderProduction.repository';
import {ICatalogOrderOptionsRepository} from '@/server/order/domain/contracts/catalogOrderOptions.repository';
import {ProductionRangeInvalidError} from '@/server/order/domain/errors/order.error';

// B8 — คำนวณยอดตามช่วงวันส่ง (docs/feature/bakery/B8-production-range.md R1–R6)
const NOW = new Date('2026-12-20T18:30:00Z'); // = จันทร์ 21 ธ.ค. เวลาไทย
const AT = new Date('2026-12-20T01:00:00Z');
type Item = ProductionWindowData['items'][number];
const item = (props: Partial<Item>): Item => ({
    productId: 'p-kati', productAttributeId: 'a-kati-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อค', ballCount: 10, latestAt: AT, dueOn: '2026-12-24', ...props,
});
const product = (id: string, name: string) => ({id, name, isActive: true, attributes: []});
const makeRepo = (): IOrderProductionRepository => ({readPendingWindow: vi.fn(), readDoneWindow: vi.fn(), sumPendingItems: vi.fn(), countPendingOrders: vi.fn()});
const makeCatalog = (): ICatalogOrderOptionsRepository => ({
    listOrderOptions: vi.fn().mockResolvedValue({products: [product('p-thai', 'แป้งชาไทย'), product('p-kati', 'แป้งกะทิ')], packTypes: [], presets: []}),
});

describe('ProductionRangeReadOrchestrator — B8', () => {
    let repo: IOrderProductionRepository;
    let catalog: ICatalogOrderOptionsRepository;
    let orchestrator: ProductionRangeReadOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        catalog = makeCatalog();
        orchestrator = new ProductionRangeReadOrchestrator(repo, catalog);
        vi.mocked(repo.readPendingWindow).mockResolvedValue({orders: [], items: [], packs: []});
        vi.mocked(repo.readDoneWindow).mockResolvedValue({orders: [], packs: []});
        vi.mocked(repo.sumPendingItems).mockResolvedValue([]);
        vi.mocked(repo.countPendingOrders).mockResolvedValue(0);
    });

    describe('R1/R6: อ่านค้างของร้านนี้ตามช่วงที่ขอ (รวมสองวัน) ด้วย query เดียว', () => {
        it('ส่ง workSpaceId/from/to ตรงตามคำสั่ง · ไม่อ่านออเดอร์เสร็จแล้ว/เลยกำหนด/หลังช่วง', async () => {
            await orchestrator.execute({workSpaceId: 'ws-1', from: '2026-12-24', to: '2027-01-08'});
            expect(repo.readPendingWindow).toHaveBeenCalledTimes(1);
            expect(repo.readPendingWindow).toHaveBeenCalledWith('ws-1', '2026-12-24', '2027-01-08');
            expect(catalog.listOrderOptions).toHaveBeenCalledWith('ws-1');
            expect(repo.readDoneWindow).not.toHaveBeenCalled();
            expect(repo.sumPendingItems).not.toHaveBeenCalled();
            expect(repo.countPendingOrders).not.toHaveBeenCalled();
        });

        it('คืนช่วงที่คำนวณจริง (from/to ในคำตอบ) · ช่วงวันเดียวได้', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1', from: '2026-12-24', to: '2026-12-24'});
            expect(result).toMatchObject({from: '2026-12-24', to: '2026-12-24'});
            expect(repo.readPendingWindow).toHaveBeenCalledWith('ws-1', '2026-12-24', '2026-12-24');
        });
    });

    describe('R2: ช่วงผิด = error (ไม่ fallback วันนี้) และไม่ query', () => {
        it.each([
            ['to ก่อน from', '2026-12-25', '2026-12-24'],
            ['from ผิดรูปแบบ', '24-12-2026', '2026-12-24'],
            ['to ไม่มีจริง', '2026-02-01', '2026-02-30'],
            ['from ว่าง', '', '2026-12-24'],
            ['ก่อนปี 2000', '1999-12-31', '2000-01-02'],
            ['หลังปี 2099', '2099-12-30', '2100-01-01'],
        ])('%s → ProductionRangeInvalidError', async (_label, from, to) => {
            await expect(orchestrator.execute({workSpaceId: 'ws-1', from, to})).rejects.toBeInstanceOf(ProductionRangeInvalidError);
            expect(repo.readPendingWindow).not.toHaveBeenCalled();
        });
    });

    describe('R3–R5: ยอดรวม · ต่อแป้ง · ต่อไส้ · จำนวน', () => {
        beforeEach(() => {
            vi.mocked(repo.readPendingWindow).mockResolvedValue({
                orders: [{id: 'o1', dueOn: '2026-12-24'}, {id: 'o2', dueOn: '2026-12-26'}, {id: 'o3', dueOn: '2026-12-26'}],
                items: [
                    item({ballCount: 100}),
                    item({productId: 'p-thai', productName: 'แป้งชาไทย', productAttributeId: 'a-thai-dark', ballCount: 218, dueOn: '2026-12-26'}),
                    item({productId: 'p-thai', productName: 'แป้งชาไทย', productAttributeId: 'a-thai-cream', attributeName: 'ครีมชีส', ballCount: 12, dueOn: '2026-12-26'}),
                    item({productId: 'p-plain', productName: 'แป้งธรรมดา', productAttributeId: null, attributeName: null, ballCount: 5, dueOn: '2026-12-26'}),
                ],
                packs: [],
            });
        });

        it('R3: ยอดรวมและกลุ่มต่อแป้งเรียงตามลำดับ catalog (แป้งนอก catalog ต่อท้าย)', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1', from: '2026-12-24', to: '2026-12-26'});
            expect(result.totalBalls).toBe(335);
            expect(result.groups.map((group) => [group.productName, group.totalBalls])).toEqual([['แป้งชาไทย', 230], ['แป้งกะทิ', 100], ['แป้งธรรมดา', 5]]);
        });

        it('R4: รวมต่อไส้ด้วยชื่อข้ามแป้ง · ไม่มีไส้ไม่อยู่ในรายการ · เรียงไทย', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1', from: '2026-12-24', to: '2026-12-26'});
            expect(result.fillings).toEqual([{name: 'ครีมชีส', ballCount: 12}, {name: 'ดาร์กช็อค', ballCount: 318}]);
        });

        it('R5: orderCount = ออเดอร์ค้างในช่วง · แป้ง = กลุ่มที่มีลูก', async () => {
            const result = await orchestrator.execute({workSpaceId: 'ws-1', from: '2026-12-24', to: '2026-12-26'});
            expect(result.orderCount).toBe(3);
            expect(result.groups).toHaveLength(3);
            expect(result.groups.every((group) => group.totalBalls > 0)).toBe(true);
        });

        it('ไม่มีค้างในช่วง → ยอด 0 · ไม่มีกลุ่ม/ไส้', async () => {
            vi.mocked(repo.readPendingWindow).mockResolvedValueOnce({orders: [], items: [], packs: []});
            const result = await orchestrator.execute({workSpaceId: 'ws-1', from: '2026-12-24', to: '2026-12-26'});
            expect(result).toEqual({from: '2026-12-24', to: '2026-12-26', orderCount: 0, totalBalls: 0, groups: [], fillings: []});
        });
    });

    it('R3: ช่วงจันทร์–อาทิตย์ ได้ยอดเท่ากับ week ของตารางสัปดาห์เดียวกัน', async () => {
        const window: ProductionWindowData = {
            orders: [{id: 'o1', dueOn: '2026-12-21'}, {id: 'o2', dueOn: '2026-12-27'}],
            items: [item({ballCount: 7, dueOn: '2026-12-21'}), item({productId: 'p-thai', productName: 'แป้งชาไทย', productAttributeId: 'a-x', attributeName: 'ใบเตย', ballCount: 9, dueOn: '2026-12-27'})],
            packs: [],
        };
        vi.mocked(repo.readPendingWindow).mockResolvedValue(window);
        const range = await orchestrator.execute({workSpaceId: 'ws-1', from: '2026-12-21', to: '2026-12-27'});
        const weekly = await new ProductionSummaryReadOrchestrator(repo, catalog, () => NOW).execute({workSpaceId: 'ws-1', date: '2026-12-21'});
        expect(range.totalBalls).toBe(weekly.week.totalBalls);
        expect(range.orderCount).toBe(weekly.week.orderCount);
        expect(range.groups).toEqual(weekly.week.groups);
    });
});
