import {describe, it, expect, beforeEach, vi} from 'vitest';
import {OrderReopenOrchestrator} from './orderReopen.orchestrator';
import {makeOrderRepo, order} from '@/server/order/testing/orderTesting.mock';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';
import {OrderNotFoundError, OrderNotReopenableError} from '@/server/order/domain/errors/order.error';

// B6b — ย้อน "เสร็จแล้ว" → ค้าง (docs/feature/bakery/B6b-done-orders.md)
describe('OrderReopenOrchestrator (B6b)', () => {
    let repo: IOrderRepository;
    const command = {id: 'o-1', workSpaceId: 'ws-1'};

    beforeEach(() => {
        repo = makeOrderRepo();
    });

    it('Rule A: ออเดอร์ DONE ของร้านนี้ → ย้อนเป็นค้าง (เรียก reopenDone ด้วย id + workSpaceId · ไม่แตะคำสั่งอื่น)', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status: 'DONE', doneAt: new Date()}));
        vi.mocked(repo.reopenDone).mockResolvedValueOnce(true);
        await new OrderReopenOrchestrator(repo).execute(command);
        expect(repo.reopenDone).toHaveBeenCalledWith('o-1', 'ws-1');
        expect(repo.replacePending).not.toHaveBeenCalled();
        expect(repo.cancelPending).not.toHaveBeenCalled();
        expect(repo.deleteCancelled).not.toHaveBeenCalled();
    });

    it('Rule A: ไม่พบออเดอร์ / ร้านอื่น → OrderNotFoundError ไม่แตะแถว (ค้นด้วย workSpaceId ของผู้เรียก)', async () => {
        await expect(new OrderReopenOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-2'})).rejects.toBeInstanceOf(OrderNotFoundError);
        expect(repo.findById).toHaveBeenCalledWith('o-1', 'ws-2');
        expect(repo.reopenDone).not.toHaveBeenCalled();
    });

    it.each(['PENDING', 'CANCELLED'] as const)('Rule A: ออเดอร์ %s ย้อนไม่ได้ → OrderNotReopenableError', async (status) => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status}));
        await expect(new OrderReopenOrchestrator(repo).execute(command)).rejects.toBeInstanceOf(OrderNotReopenableError);
        expect(repo.reopenDone).not.toHaveBeenCalled();
    });

    it('Rule B: สถานะเปลี่ยนพร้อมกัน (updateMany ได้ 0 แถว) → throw ไม่เงียบ', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status: 'DONE', doneAt: new Date()}));
        vi.mocked(repo.reopenDone).mockResolvedValueOnce(false);
        await expect(new OrderReopenOrchestrator(repo).execute(command)).rejects.toBeInstanceOf(OrderNotReopenableError);
    });
});
