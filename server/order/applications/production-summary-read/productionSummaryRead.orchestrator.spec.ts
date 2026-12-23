import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductionSummaryReadOrchestrator} from './productionSummaryRead.orchestrator';
import {IOrderProductionRepository} from '@/server/order/domain/repositories/orderProduction.repository';
import {ProductionItemRow} from '@/server/order/domain/services/productionSummary.service';

// B5 — docs/feature/bakery/B5-production-tab.md กติกา 1, 2, 6, 9
const NOW = new Date('2026-12-20T18:30:00Z'); // = 21 ธ.ค. 01:30 เวลาไทย
const TODAY = '2026-12-21';
const makeRepo = (): IOrderProductionRepository => ({sumPendingItems: vi.fn(), countPendingOrders: vi.fn()});
const item = (ballCount: number): ProductionItemRow => ({
    productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount, latestAt: NOW,
});

describe('ProductionSummaryReadOrchestrator — B5', () => {
    let repo: IOrderProductionRepository;
    let orchestrator: ProductionSummaryReadOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new ProductionSummaryReadOrchestrator(repo, () => NOW);
        vi.mocked(repo.sumPendingItems).mockResolvedValue([]);
        vi.mocked(repo.countPendingOrders).mockResolvedValue(0);
    });

    it('อ่านยอดของวันส่งที่เลือก (ค้างเท่านั้น — repository) แล้วสรุปต่อแป้ง/ไส้ + จำนวนออเดอร์', async () => {
        vi.mocked(repo.sumPendingItems).mockResolvedValueOnce([item(30), item(15)]);
        vi.mocked(repo.countPendingOrders).mockResolvedValueOnce(3);
        const result = await orchestrator.execute({workSpaceId: 'ws-1', date: '2026-12-24'});
        expect(repo.sumPendingItems).toHaveBeenCalledWith('ws-1', {on: '2026-12-24'});
        expect(repo.countPendingOrders).toHaveBeenCalledWith('ws-1', {on: '2026-12-24'});
        expect(result).toMatchObject({date: '2026-12-24', today: TODAY, totalBalls: 45, orderCount: 3, overdue: null});
        expect(result.groups[0].items[0].ballCount).toBe(45);
    });

    it('Rule E: ดูวันอื่น (ไม่ใช่วันนี้) → ไม่อ่านเลยกำหนด', async () => {
        await orchestrator.execute({workSpaceId: 'ws-1', date: '2026-12-24'});
        expect(repo.sumPendingItems).toHaveBeenCalledTimes(1);
        expect(repo.countPendingOrders).not.toHaveBeenCalledWith('ws-1', expect.objectContaining({before: expect.anything()}));
    });

    it('Rule E: ดูวันนี้ + มีออเดอร์ค้างวันส่งก่อนวันนี้ → overdue พร้อมยอด', async () => {
        vi.mocked(repo.countPendingOrders).mockImplementation(async (_ws, due) => ('before' in due ? 2 : 1));
        vi.mocked(repo.sumPendingItems).mockImplementation(async (_ws, due) => ('before' in due ? [item(20)] : [item(5)]));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', date: TODAY});
        expect(repo.sumPendingItems).toHaveBeenCalledWith('ws-1', {before: TODAY});
        expect(result.overdue).toMatchObject({orderCount: 2, totalBalls: 20});
        expect(result.totalBalls).toBe(5);
    });

    it('Rule E: ดูวันนี้แต่ไม่มีเลยกำหนด → overdue = null', async () => {
        const result = await orchestrator.execute({workSpaceId: 'ws-1', date: TODAY});
        expect(result.overdue).toBeNull();
    });

    it('Rule F: ไม่ส่งวันที่ / ผิดรูปแบบ / วันที่ไม่มีจริง → ใช้วันนี้ตามเวลาไทย', async () => {
        for (const date of [undefined, '', '24-12-2026', '2026-02-30', 'x']) {
            const result = await orchestrator.execute({workSpaceId: 'ws-1', date});
            expect(result.date).toBe(TODAY);
        }
        expect(repo.sumPendingItems).toHaveBeenCalledWith('ws-1', {on: TODAY});
    });
});
