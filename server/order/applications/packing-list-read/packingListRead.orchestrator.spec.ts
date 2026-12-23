import {describe, it, expect, beforeEach, vi} from 'vitest';
import {PackingListReadOrchestrator} from './packingListRead.orchestrator';
import {makeOrderRepo, order} from '@/server/order/testing/orderTesting.mock';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';

// B6 Rule A/B/D — รายการแพ็กอ่านออเดอร์ค้างชุดเดียวกับหน้า / สดทุกครั้ง (docs/feature/bakery/B6-packing-tab.md)
describe('PackingListReadOrchestrator (B6)', () => {
    let repo: IOrderRepository;

    beforeEach(() => {
        repo = makeOrderRepo();
    });

    it('Rule A/D: อ่านเฉพาะออเดอร์ค้างของร้านนี้ผ่าน list(PENDING) เดียวกับหน้า / · ลำดับตามที่ repository เรียงวันส่งมา', async () => {
        vi.mocked(repo.list).mockResolvedValueOnce([order({id: 'o-near', dueOn: '2026-12-21'}), order({id: 'o-far', dueOn: '2026-12-30'})]);
        const result = await new PackingListReadOrchestrator(repo, () => new Date('2026-12-23T03:00:00.000Z')).execute({workSpaceId: 'ws-1'});
        expect(repo.list).toHaveBeenCalledWith('ws-1', 'PENDING');
        expect(result.orders.map((entry) => entry.id)).toEqual(['o-near', 'o-far']);
    });

    it('Rule B: ส่ง today ตามเวลาไทยมาให้ตัดสินเลยกำหนด (17:00 UTC = วันถัดไปของไทย)', async () => {
        const result = await new PackingListReadOrchestrator(repo, () => new Date('2026-12-22T17:00:00.000Z')).execute({workSpaceId: 'ws-1'});
        expect(result.today).toBe('2026-12-23');
    });

    it('Rule C: ใช้ผลของ toOrderResponse เดิม — แยกยอดสูตร/เดี่ยว ไม่มีกฎจัดกลุ่มที่สอง', async () => {
        vi.mocked(repo.list).mockResolvedValueOnce([order({
            presets: [{presetId: 'ps-mix', presetName: 'กะทิคละไส้', quantity: 2, sortOrder: 0}],
            items: [
                {productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 20, presetId: 'ps-mix', sortOrder: 0},
                {productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 5, presetId: null, sortOrder: 1},
            ],
        })]);
        const [first] = (await new PackingListReadOrchestrator(repo).execute({workSpaceId: 'ws-1'})).orders;
        expect(first.presets).toEqual([{presetId: 'ps-mix', presetName: 'กะทิคละไส้', quantity: 2, ballCount: 20}]);
        expect({presetBalls: first.presetBalls, singleBalls: first.singleBalls, totalBalls: first.totalBalls}).toEqual({presetBalls: 20, singleBalls: 5, totalBalls: 25});
    });
});
