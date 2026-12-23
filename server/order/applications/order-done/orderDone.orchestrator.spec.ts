import {describe, it, expect, beforeEach, vi} from 'vitest';
import {OrderDoneOrchestrator} from './orderDone.orchestrator';
import {makeOrderRepo, order} from '@/server/order/testing/orderTesting.mock';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';
import {OrderNotCompletableError, OrderNotFoundError} from '@/server/order/domain/errors/order.error';

// B6 Rule E/G — "เสร็จแล้ว": PENDING → DONE (docs/feature/bakery/B6-packing-tab.md)
describe('OrderDoneOrchestrator (B6)', () => {
    let repo: IOrderRepository;
    const command = {id: 'o-1', workSpaceId: 'ws-1'};

    beforeEach(() => {
        repo = makeOrderRepo();
    });

    it('Rule E: ออเดอร์ค้าง → DONE พร้อม doneAt (ไม่ลบแถว ไม่ยกเลิก)', async () => {
        const at = new Date('2026-12-23T03:00:00.000Z');
        vi.mocked(repo.findById).mockResolvedValueOnce(order());
        vi.mocked(repo.markDonePending).mockResolvedValueOnce(true);
        await new OrderDoneOrchestrator(repo, () => at).execute(command);
        expect(repo.markDonePending).toHaveBeenCalledWith('o-1', 'ws-1', at);
        expect(repo.cancelPending).not.toHaveBeenCalled();
        expect(repo.deleteCancelled).not.toHaveBeenCalled();
    });

    it('Rule E: ไม่พบออเดอร์ → OrderNotFoundError ไม่แตะแถว', async () => {
        await expect(new OrderDoneOrchestrator(repo).execute(command)).rejects.toBeInstanceOf(OrderNotFoundError);
        expect(repo.markDonePending).not.toHaveBeenCalled();
    });

    it.each(['DONE', 'CANCELLED'] as const)('Rule E: ออเดอร์ %s กดเสร็จแล้วไม่ได้ → OrderNotCompletableError', async (status) => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status}));
        await expect(new OrderDoneOrchestrator(repo).execute(command)).rejects.toBeInstanceOf(OrderNotCompletableError);
        expect(repo.markDonePending).not.toHaveBeenCalled();
    });

    it('Rule E: สถานะเปลี่ยนพร้อมกัน (updateMany ได้ 0 แถว) → throw ไม่เงียบ', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order());
        vi.mocked(repo.markDonePending).mockResolvedValueOnce(false);
        await expect(new OrderDoneOrchestrator(repo).execute(command)).rejects.toBeInstanceOf(OrderNotCompletableError);
    });

    it('Rule G: ออเดอร์ร้านอื่น → ไม่พบ (ค้นด้วย workSpaceId ของผู้เรียก)', async () => {
        await expect(new OrderDoneOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-2'})).rejects.toBeInstanceOf(OrderNotFoundError);
        expect(repo.findById).toHaveBeenCalledWith('o-1', 'ws-2');
        expect(repo.markDonePending).not.toHaveBeenCalled();
    });
});
