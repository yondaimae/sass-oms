import {describe, it, expect, beforeEach, vi} from 'vitest';
import {OrderCancelOrchestrator} from './orderCancel.orchestrator';
import {makeOrderRepo, order} from '@/server/order/testing/orderTesting.mock';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';
import {OrderNotEditableError, OrderNotFoundError} from '@/server/order/domain/errors/order.error';

describe('OrderCancelOrchestrator (B4)', () => {
    let repo: IOrderRepository;

    beforeEach(() => {
        repo = makeOrderRepo();
    });

    it('Rule F: ยกเลิกออเดอร์ค้าง → CANCELLED (ไม่ลบแถว)', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order());
        vi.mocked(repo.cancelPending).mockResolvedValueOnce(true);
        await new OrderCancelOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-1'});
        expect(repo.cancelPending).toHaveBeenCalledWith('o-1', 'ws-1', expect.any(Date));
        expect(repo.deleteCancelled).not.toHaveBeenCalled();
    });

    it.each(['DONE', 'CANCELLED'] as const)('Rule F: ออเดอร์ %s ยกเลิกไม่ได้', async (status) => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status}));
        await expect(new OrderCancelOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-1'})).rejects.toBeInstanceOf(OrderNotEditableError);
        expect(repo.cancelPending).not.toHaveBeenCalled();
    });

    it('Rule G: ยกเลิกออเดอร์ร้านอื่นไม่ได้', async () => {
        await expect(new OrderCancelOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-2'})).rejects.toBeInstanceOf(OrderNotFoundError);
        expect(repo.findById).toHaveBeenCalledWith('o-1', 'ws-2');
        expect(repo.cancelPending).not.toHaveBeenCalled();
    });

    it('Rule F: สถานะเปลี่ยนพร้อมกัน (ยกเลิกไม่ติด) → ยกเลิกไม่ได้', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order());
        vi.mocked(repo.cancelPending).mockResolvedValueOnce(false);
        await expect(new OrderCancelOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-1'})).rejects.toBeInstanceOf(OrderNotEditableError);
    });
});
