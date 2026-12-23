import {describe, it, expect, beforeEach, vi} from 'vitest';
import {OrderCreateOrchestrator} from './orderCreate.orchestrator';
import {catalogOptions, content, makeCatalog, makeOrderRepo} from '@/server/order/testing/orderTesting.mock';
import {IOrderRepository} from '@/server/order/domain/repositories/order.repository';
import {OrderEntity} from '@/server/order/domain/entities/order.entity';
import {
    OrderAttributeRequiredError,
    OrderItemUnavailableError,
    OrderPackTypeUnavailableError,
    OrderPresetUnavailableError,
} from '@/server/order/domain/errors/order.error';

describe('OrderCreateOrchestrator (B4)', () => {
    let repo: IOrderRepository;

    beforeEach(() => {
        repo = makeOrderRepo();
    });

    const created = () => vi.mocked(repo.create).mock.calls[0][0] as OrderEntity;

    it('บันทึกออเดอร์ค้าง พร้อมชื่อแป้ง/ไส้/แพ็ก ณ ตอนสั่ง (คัดลอกจาก catalog)', async () => {
        await new OrderCreateOrchestrator(repo, makeCatalog()).execute(content());
        const entity = created();
        expect(entity.status).toBe('PENDING');
        expect(entity.workSpaceId).toBe('ws-1');
        expect(entity.items).toEqual([{productId: 'p-kati', productAttributeId: 'a-dark', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก',
            ballCount: 10, presetId: null, sortOrder: 0}]);
        expect(entity.packs).toEqual([{packTypeId: 'pk-bag', packTypeName: 'ถุง', packBallCount: 10, quantity: 1, sortOrder: 0}]);
    });

    it('Rule B: คู่ซ้ำรวมเป็นแถวเดียวตอนบันทึก', async () => {
        await new OrderCreateOrchestrator(repo, makeCatalog()).execute(content({
            items: [
                {productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 3, presetId: null},
                {productId: 'p-plain', productAttributeId: null, ballCount: 2, presetId: null},
                {productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 4, presetId: null},
            ],
        }));
        expect(created().items.map((item) => [item.productId, item.productAttributeId, item.ballCount, item.sortOrder]))
            .toEqual([['p-kati', 'a-dark', 7, 0], ['p-plain', null, 2, 1]]);
    });

    it('Rule B: แป้งที่มีไส้ต้องเลือกไส้', async () => {
        await expect(new OrderCreateOrchestrator(repo, makeCatalog()).execute(content({
            items: [{productId: 'p-kati', productAttributeId: null, ballCount: 10, presetId: null}],
        }))).rejects.toBeInstanceOf(OrderAttributeRequiredError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule B: เพิ่มใหม่ได้เฉพาะแป้ง/ไส้ที่เปิดอยู่ (ไม่อยู่ในตัวเลือกของร้าน = ปิด/ลบ/ร้านอื่น)', async () => {
        await expect(new OrderCreateOrchestrator(repo, makeCatalog()).execute(content({
            items: [{productId: 'p-other-shop', productAttributeId: null, ballCount: 10, presetId: null}],
        }))).rejects.toBeInstanceOf(OrderItemUnavailableError);
        await expect(new OrderCreateOrchestrator(repo, makeCatalog()).execute(content({
            items: [{productId: 'p-kati', productAttributeId: 'a-closed', ballCount: 10, presetId: null}],
        }))).rejects.toBeInstanceOf(OrderItemUnavailableError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule C: เลือกสูตรที่ใช้ไม่ได้ไม่ได้ (สูตรไม่อยู่ในรายการสูตรที่ใช้ได้ตอนบันทึก)', async () => {
        await expect(new OrderCreateOrchestrator(repo, makeCatalog(catalogOptions({presets: []}))).execute(content({
            presets: [{presetId: 'ps-mix', quantity: 1}],
            items: [{productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 10, presetId: 'ps-mix'}],
        }))).rejects.toBeInstanceOf(OrderPresetUnavailableError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule C (B4b): แถวอ้างสูตรที่ไม่ได้เติมในออเดอร์นี้ (presetId ลอย) → ไม่ผ่าน', async () => {
        await expect(new OrderCreateOrchestrator(repo, makeCatalog()).execute(content({
            presets: [],
            items: [{productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 10, presetId: 'ps-mix'}],
        }))).rejects.toBeInstanceOf(OrderPresetUnavailableError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule C (B4b): แถวจากสูตรที่ใช้ได้ บันทึกพร้อมสูตรที่เติม (ชื่อ ณ ตอนสั่ง · จำนวนแพ็ก) แยกจากแถวสั่งเดี่ยว', async () => {
        await new OrderCreateOrchestrator(repo, makeCatalog()).execute(content({
            presets: [{presetId: 'ps-mix', quantity: 1}, {presetId: 'ps-mix', quantity: 1}], // เติมสูตรเดิมซ้ำ = รวมจำนวน
            items: [
                {productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 10, presetId: 'ps-mix'},
                {productId: 'p-kati', productAttributeId: 'a-taro', ballCount: 10, presetId: 'ps-mix'},
                {productId: 'p-kati', productAttributeId: 'a-dark', ballCount: 3, presetId: null}, // คู่เดียวกับแถวสูตร แต่สั่งเดี่ยว — ไม่รวมกัน
            ],
            packs: [{packTypeId: 'pk-bag', quantity: 2}],
        }));
        expect(created().items.map((item) => [item.presetId, item.ballCount])).toEqual([['ps-mix', 10], ['ps-mix', 10], [null, 3]]);
        expect(created().presets).toEqual([{presetId: 'ps-mix', presetName: 'กะทิคละไส้', quantity: 2, sortOrder: 0}]);
    });

    it('Rule E: แพ็กต้องเปิดอยู่', async () => {
        await expect(new OrderCreateOrchestrator(repo, makeCatalog()).execute(content({packs: [{packTypeId: 'pk-closed', quantity: 1}]})))
            .rejects.toBeInstanceOf(OrderPackTypeUnavailableError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule E: ลูกไม่เท่าความจุแพ็ก บันทึกได้', async () => {
        await new OrderCreateOrchestrator(repo, makeCatalog()).execute(content({
            items: [{productId: 'p-plain', productAttributeId: null, ballCount: 7, presetId: null}],
            packs: [{packTypeId: 'pk-bag', quantity: 2}],
        }));
        expect(created().totalBalls).toBe(7);
        expect(created().packCapacity).toBe(20);
    });

    it('Rule G: อ่านตัวเลือก catalog ของร้านตัวเองเท่านั้น (workSpaceId จากคำสั่ง)', async () => {
        const catalog = makeCatalog();
        await new OrderCreateOrchestrator(repo, catalog).execute(content({workSpaceId: 'ws-9'}));
        expect(catalog.listOrderOptions).toHaveBeenCalledWith('ws-9');
        expect(created().workSpaceId).toBe('ws-9');
    });
});
