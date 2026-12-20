import {describe, it, expect, vi} from 'vitest';
import {CatalogOrderOptionsReadOrchestrator} from './catalogOrderOptionsRead.orchestrator';
import {makePackTypeRepo, makePresetRepo, packType, preset} from '@/server/catalog/testing/packPresetRepository.mock';
import {makeProductRepo, product} from '@/server/catalog/testing/productRepository.mock';

// B4 — ตัวเลือกของหน้ากรอกออเดอร์ (ส่งต่อ B4 ใน docs/crumb/B3-RESULT.md) — คำนวณสดทุกครั้ง ไม่ cache
describe('CatalogOrderOptionsReadOrchestrator', () => {
    const setup = () => {
        const products = makeProductRepo();
        const packTypes = makePackTypeRepo();
        const presets = makePresetRepo();
        return {products, packTypes, presets, orchestrator: new CatalogOrderOptionsReadOrchestrator(presets, packTypes, products)};
    };

    it('Rule C: ให้เลือกเฉพาะสูตรที่เปิดอยู่และใช้ได้ (คำนวณสด ณ ตอนอ่าน)', async () => {
        const {products, packTypes, presets, orchestrator} = setup();
        vi.mocked(products.list).mockResolvedValueOnce([product({
            id: 'p-1', name: 'แป้งกะทิ',
            attributes: [{id: 'a-1', workSpaceId: 'ws-1', productId: 'p-1', groupName: 'ไส้', name: 'ดาร์กช็อก', isActive: true, sortOrder: 0}],
        })]);
        vi.mocked(packTypes.list).mockResolvedValueOnce([packType({id: 'pk-1', ballCount: 10})]);
        vi.mocked(presets.list).mockResolvedValueOnce([
            preset({id: 'ps-ok', items: [{productId: 'p-1', productAttributeId: 'a-1', ballCount: 10, sortOrder: 0, productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก'}]}),
            preset({id: 'ps-off', name: 'ปิด', isActive: false}),
            preset({id: 'ps-broken', name: 'ยอดไม่ตรง', items: [{productId: 'p-1', productAttributeId: 'a-1', ballCount: 9, sortOrder: 0}]}),
        ]);
        const result = await orchestrator.execute({workSpaceId: 'ws-1'});
        expect(result.presets.map((row) => row.id)).toEqual(['ps-ok']);
        expect(result.presets[0]).toMatchObject({packTypeId: 'pk-1', packSize: 10,
            items: [{productId: 'p-1', productAttributeId: 'a-1', productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก', ballCount: 10}]});
        expect(products.list).toHaveBeenCalledWith('ws-1');
    });

    it('Rule B/E: ตัวเลือกแป้ง/ไส้/แพ็กมีเฉพาะที่เปิดอยู่', async () => {
        const {products, packTypes, orchestrator} = setup();
        vi.mocked(products.list).mockResolvedValueOnce([
            product({id: 'p-1', attributes: [
                {id: 'a-on', workSpaceId: 'ws-1', productId: 'p-1', groupName: 'ไส้', name: 'เผือก', isActive: true, sortOrder: 0},
                {id: 'a-off', workSpaceId: 'ws-1', productId: 'p-1', groupName: 'ไส้', name: 'ชาไทย', isActive: false, sortOrder: 1},
            ]}),
            product({id: 'p-off', name: 'ปิด', isActive: false, attributes: []}),
        ]);
        vi.mocked(packTypes.list).mockResolvedValueOnce([packType({id: 'pk-on'}), packType({id: 'pk-off', name: 'กล่อง', isActive: false})]);
        const result = await orchestrator.execute({workSpaceId: 'ws-1'});
        expect(result.products.map((row) => [row.id, row.attributes.map((attribute) => attribute.id)])).toEqual([['p-1', ['a-on']]]);
        expect(result.packTypes.map((row) => row.id)).toEqual(['pk-on']);
    });
});
