import {describe, it, expect, beforeEach, vi} from 'vitest';
import {OrderUpdateOrchestrator} from './orderUpdate.orchestrator';
import {catalogOptions, content, makeCatalog, makeOrderRepo, order} from '@/server/order/testing/orderTesting.mock';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';
import {OrderItemUnavailableError, OrderNotEditableError, OrderNotFoundError} from '@/server/order/domain/errors/order.error';

const update = (overrides: Record<string, unknown> = {}) => ({...content(overrides), id: 'o-1'});

describe('OrderUpdateOrchestrator (B4)', () => {
    let repo: IOrderRepository;

    beforeEach(() => {
        repo = makeOrderRepo();
        vi.mocked(repo.replacePending).mockImplementation(async () => order());
    });

    it('Rule F: แก้ได้เฉพาะออเดอร์ค้าง — แทนแถวทั้งชุด', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order());
        await new OrderUpdateOrchestrator(repo, makeCatalog()).execute(update({dueOn: '2026-12-26'}));
        expect(repo.replacePending).toHaveBeenCalledWith('o-1', 'ws-1', expect.objectContaining({
            dueOn: '2026-12-26',
            items: [expect.objectContaining({productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 10})],
            packs: [expect.objectContaining({packTypeId: 'pk-bag', quantity: 1})],
        }));
    });

    it.each(['DONE', 'CANCELLED'] as const)('Rule F: ออเดอร์ %s แก้ไม่ได้ (ยกเลิกแล้วแก้ไม่ได้)', async (status) => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({status}));
        await expect(new OrderUpdateOrchestrator(repo, makeCatalog()).execute(update())).rejects.toBeInstanceOf(OrderNotEditableError);
        expect(repo.replacePending).not.toHaveBeenCalled();
    });

    it('Rule F: สถานะเปลี่ยนระหว่างแก้ (ถูกยกเลิกพร้อมกัน) → แก้ไม่ได้ ไม่เขียนทับ', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order());
        vi.mocked(repo.replacePending).mockResolvedValueOnce(null);
        await expect(new OrderUpdateOrchestrator(repo, makeCatalog()).execute(update())).rejects.toBeInstanceOf(OrderNotEditableError);
    });

    it('Rule G: แก้ออเดอร์ร้านอื่นไม่ได้ (ไม่พบในร้านนี้)', async () => {
        await expect(new OrderUpdateOrchestrator(repo, makeCatalog()).execute(update({workSpaceId: 'ws-2'}))).rejects.toBeInstanceOf(OrderNotFoundError);
        expect(repo.findById).toHaveBeenCalledWith('o-1', 'ws-2');
        expect(repo.replacePending).not.toHaveBeenCalled();
    });

    it('Rule F: แก้ออเดอร์ที่มีแป้งถูกปิดไปแล้ว คงแถวเดิมไว้ได้ — ชื่อ ณ ตอนสั่งเดิม', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({
            items: [{productId: 'p-old', productAttributeId: null, productName: 'แป้งเลิกขาย', attributeName: null, ballCount: 10, presetId: null, sortOrder: 0}],
            packs: [{packTypeId: 'pk-old', packTypeName: 'กล่องเก่า', packBallCount: 12, quantity: 1, sortOrder: 0}],
        }));
        await new OrderUpdateOrchestrator(repo, makeCatalog()).execute(update({
            items: [
                {productId: 'p-old', productAttributeId: null, ballCount: 5, presetId: null},
                {productId: 'p-plain', productAttributeId: null, ballCount: 5, presetId: null},
            ],
            packs: [{packTypeId: 'pk-old', quantity: 1}],
        }));
        const data = vi.mocked(repo.replacePending).mock.calls[0][2];
        expect(data.items).toEqual([
            {productId: 'p-old', productAttributeId: null, productName: 'แป้งเลิกขาย', attributeName: null, ballCount: 5, presetId: null, sortOrder: 0},
            {productId: 'p-plain', productAttributeId: null, productName: 'แป้งธรรมดา', attributeName: null, ballCount: 5, presetId: null, sortOrder: 1},
        ]);
        expect(data.packs).toEqual([{packTypeId: 'pk-old', packTypeName: 'กล่องเก่า', packBallCount: 12, quantity: 1, sortOrder: 0}]);
    });

    it('Rule B: ตอนแก้ เพิ่มแป้งที่ปิดอยู่ใหม่ไม่ได้ (ไม่ได้อยู่ในออเดอร์เดิม)', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order());
        await expect(new OrderUpdateOrchestrator(repo, makeCatalog(catalogOptions())).execute(update({
            items: [{productId: 'p-closed', productAttributeId: null, ballCount: 5, presetId: null}],
        }))).rejects.toBeInstanceOf(OrderItemUnavailableError);
        expect(repo.replacePending).not.toHaveBeenCalled();
    });

    it('Rule C: แก้สูตรทีหลัง ออเดอร์เดิมไม่เปลี่ยน — แถวที่คงไว้ไม่ต้องอ้างสูตรที่ยังใช้ได้', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({
            items: [{productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 10, presetId: 'ps-old', sortOrder: 0}],
        }));
        await new OrderUpdateOrchestrator(repo, makeCatalog(catalogOptions({presets: []}))).execute(update({
            items: [{productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 10, presetId: 'ps-old'}],
        }));
        expect(vi.mocked(repo.replacePending).mock.calls[0][2].items[0].presetId).toBe('ps-old');
    });

    it('review L8: แถวที่คงไว้ใช้ presetId ของออเดอร์เดิม ไม่เชื่อค่าที่ client ส่งมา', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(order({
            items: [{productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 10, presetId: 'ps-old', sortOrder: 0}],
        }));
        await new OrderUpdateOrchestrator(repo, makeCatalog(catalogOptions({presets: []}))).execute(update({
            items: [{productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 10, presetId: 'ps-other-shop'}],
        }));
        expect(vi.mocked(repo.replacePending).mock.calls[0][2].items[0].presetId).toBe('ps-old');
    });
});
