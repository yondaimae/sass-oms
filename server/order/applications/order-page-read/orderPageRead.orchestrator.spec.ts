import {describe, it, expect, beforeEach, vi} from 'vitest';
import {OrderPageReadOrchestrator} from './orderPageRead.orchestrator';
import {makeCatalog, makeOrderRepo, order} from '@/server/order/testing/orderTesting.mock';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';

describe('OrderPageReadOrchestrator (B4)', () => {
    let repo: IOrderRepository;

    beforeEach(() => {
        repo = makeOrderRepo();
    });

    it('รายการค้างของร้าน + ตัวเลือก catalog + วันนี้ตามเวลาไทย · ยอดรวม/ลูก/ความจุคำนวณให้', async () => {
        vi.mocked(repo.list).mockResolvedValueOnce([order({itemsAmount: 450, shippingAmount: 50})]);
        const catalog = makeCatalog();
        const page = await new OrderPageReadOrchestrator(repo, catalog, () => new Date('2026-12-20T23:30:00.000Z'))
            .execute({workSpaceId: 'ws-1', status: 'PENDING'});
        expect(repo.list).toHaveBeenCalledWith('ws-1', 'PENDING');
        expect(catalog.listOrderOptions).toHaveBeenCalledWith('ws-1');
        expect(page.today).toBe('2026-12-21');
        expect(page.orders[0]).toMatchObject({id: 'o-1', customerName: 'คุณแอน', totalAmount: 500, totalBalls: 10, packCapacity: 10});
        expect(page.options.presets.map((preset) => preset.id)).toEqual(['ps-mix']);
    });

    it('B6b: ตัวกรอง "เสร็จแล้ว" อ่านรายการ DONE และส่งวันที่เสร็จ (doneAt) กลับไป', async () => {
        const doneAt = new Date('2026-12-22T09:00:00.000Z');
        vi.mocked(repo.list).mockResolvedValueOnce([order({status: 'DONE', doneAt})]);
        const page = await new OrderPageReadOrchestrator(repo, makeCatalog()).execute({workSpaceId: 'ws-1', status: 'DONE'});
        expect(repo.list).toHaveBeenCalledWith('ws-1', 'DONE');
        expect(page.orders[0]).toMatchObject({status: 'DONE', doneAt: doneAt.toISOString()});
    });

    it('B6b: ออเดอร์ค้างไม่มี doneAt', async () => {
        vi.mocked(repo.list).mockResolvedValueOnce([order()]);
        const page = await new OrderPageReadOrchestrator(repo, makeCatalog()).execute({workSpaceId: 'ws-1', status: 'PENDING'});
        expect(page.orders[0].doneAt).toBeNull();
    });

    it('ตัวกรอง "ยกเลิกแล้ว" อ่านรายการยกเลิก', async () => {
        await new OrderPageReadOrchestrator(repo, makeCatalog()).execute({workSpaceId: 'ws-1', status: 'CANCELLED'});
        expect(repo.list).toHaveBeenCalledWith('ws-1', 'CANCELLED');
    });
});
