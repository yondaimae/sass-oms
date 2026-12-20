import {describe, it, expect, beforeEach, vi} from 'vitest';
import {OrderDeleteOrchestrator} from './orderDelete.orchestrator';
import {makeOrderRepo, order} from '@/server/order/testing/orderTesting.mock';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';
import {OrderNotDeletableError, OrderNotFoundError} from '@/server/order/domain/errors/order.error';

describe('OrderDeleteOrchestrator (B4 rule 9b)', () => {
    let repo: IOrderRepository;

    beforeEach(() => {
        repo = makeOrderRepo();
    });

    it('Rule F: ลบ = หายทั้งออเดอร์ แถวขนม และแพ็ก (ยกเลิกแล้วเท่านั้น)', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status: 'CANCELLED'}));
        vi.mocked(repo.deleteCancelled).mockResolvedValueOnce(true);
        await new OrderDeleteOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-1'});
        expect(repo.deleteCancelled).toHaveBeenCalledWith('o-1', 'ws-1');
    });

    it.each(['PENDING', 'DONE'] as const)('Rule F: ลบได้เฉพาะออเดอร์ที่ยกเลิกแล้ว — %s ลบไม่ได้', async (status) => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status}));
        await expect(new OrderDeleteOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-1'})).rejects.toBeInstanceOf(OrderNotDeletableError);
        expect(repo.deleteCancelled).not.toHaveBeenCalled();
    });

    it('Rule G: ลบออเดอร์ร้านอื่นไม่ได้', async () => {
        await expect(new OrderDeleteOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-2'})).rejects.toBeInstanceOf(OrderNotFoundError);
        expect(repo.deleteCancelled).not.toHaveBeenCalled();
    });

    it('Rule F: ลบไม่ติด (สถานะเปลี่ยน/หายไปพร้อมกัน) → ลบไม่ได้', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status: 'CANCELLED'}));
        vi.mocked(repo.deleteCancelled).mockResolvedValueOnce(false);
        await expect(new OrderDeleteOrchestrator(repo).execute({id: 'o-1', workSpaceId: 'ws-1'})).rejects.toBeInstanceOf(OrderNotDeletableError);
    });
});
