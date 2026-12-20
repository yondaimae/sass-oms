import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PresetListOrchestrator} from './presetList.orchestrator';
import {IPresetRepository} from '@/server/catalog/domain/repositories/preset.repository';
import {IPackTypeRepository} from '@/server/catalog/domain/repositories/packType.repository';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {makePackTypeRepo, makePresetRepo, packType, preset} from '@/server/catalog/testing/packPresetRepository.mock';
import {attribute, makeProductRepo, product} from '@/server/catalog/testing/productRepository.mock';

// B3 กติกา 4 ⭐ — "ใช้ได้หรือไม่" คำนวณตอนอ่าน (ไม่เก็บในฐาน) จากสถานะแป้ง/ไส้/แพ็กปัจจุบัน
const dark = attribute({id: 'dark', productId: 'kati', name: 'ดาร์กช็อก'});
const white = attribute({id: 'white', productId: 'kati', name: 'ไวท์ช็อก', sortOrder: 1});
const kati = (props = {}) => product({id: 'kati', name: 'แป้งกะทิ', attributes: [dark.toJSON(), white.toJSON()], ...props});
const katiPreset = preset({
    items: [
        {productId: 'kati', productAttributeId: 'dark', ballCount: 5, sortOrder: 0, productName: 'แป้งกะทิ', attributeName: 'ดาร์กช็อก'},
        {productId: 'kati', productAttributeId: 'white', ballCount: 5, sortOrder: 1, productName: 'แป้งกะทิ', attributeName: 'ไวท์ช็อก'},
    ],
});

describe('PresetListOrchestrator', () => {
    let presets: IPresetRepository;
    let packs: IPackTypeRepository;
    let products: IProductRepository;
    const run = () => new PresetListOrchestrator(presets, packs, products).execute({workSpaceId: 'ws-1'});

    beforeEach(() => {
        presets = makePresetRepo();
        packs = makePackTypeRepo();
        products = makeProductRepo();
        vi.mocked(presets.list).mockResolvedValue([katiPreset]);
        vi.mocked(packs.list).mockResolvedValue([packType()]);
        vi.mocked(products.list).mockResolvedValue([kati()]);
    });

    it('สูตรที่ครบ = ใช้ได้ พร้อมยอดลูกและขนาดแพ็ก', async () => {
        const {presets: [row]} = await run();
        expect(row).toMatchObject({id: 'ps-1', packTypeName: 'ถุง', packSize: 10, totalBalls: 10, isUsable: true, problems: []});
        expect(row.items[0]).toEqual({productId: 'kati', productName: 'แป้งกะทิ', productAttributeId: 'dark', attributeName: 'ดาร์กช็อก', ballCount: 5});
    });

    it('Rule C: แป้งหรือไส้ในสูตรถูกลบ/ปิด → ใช้ไม่ได้ พร้อมเหตุผล', async () => {
        vi.mocked(products.list).mockResolvedValueOnce([kati({attributes: [{...dark.toJSON(), isActive: false}, white.toJSON()]})]);
        const {presets: [row]} = await run();
        expect(row.isUsable).toBe(false);
        expect(row.problems).toEqual([{code: 'ATTRIBUTE_UNAVAILABLE', productId: 'kati', productAttributeId: 'dark'}]);

        vi.mocked(products.list).mockResolvedValueOnce([]); // แป้งถูกลบ
        expect((await run()).presets[0].problems).toEqual([{code: 'PRODUCT_UNAVAILABLE', productId: 'kati'}]);
    });

    it('Rule C: แพ็กถูกลบ/ปิด → ใช้ไม่ได้ (แพ็กที่ลบแล้วไม่รู้ขนาด)', async () => {
        vi.mocked(packs.list).mockResolvedValueOnce([]);
        const {presets: [row]} = await run();
        expect(row).toMatchObject({isUsable: false, packSize: null, packTypeName: 'ถุง', problems: [{code: 'PACK_TYPE_UNAVAILABLE'}]});

        vi.mocked(packs.list).mockResolvedValueOnce([packType({isActive: false})]);
        expect((await run()).presets[0].problems).toEqual([{code: 'PACK_TYPE_UNAVAILABLE'}]);
    });

    it('Rule C: เปลี่ยนขนาดแพ็กจนยอดไม่เท่า → ใช้ไม่ได้', async () => {
        vi.mocked(packs.list).mockResolvedValueOnce([packType({ballCount: 20})]);
        expect((await run()).presets[0]).toMatchObject({
            isUsable: false, packSize: 20, totalBalls: 10, problems: [{code: 'BALL_COUNT_MISMATCH', total: 10, packSize: 20}],
        });
    });

    it('ตัวเลือกของตัวแก้สูตร = เฉพาะแป้ง/ไส้/แพ็กที่เปิดอยู่และไม่ถูกลบ', async () => {
        vi.mocked(packs.list).mockResolvedValueOnce([packType(), packType({id: 'pk-off', name: 'ปิด', isActive: false})]);
        vi.mocked(products.list).mockResolvedValueOnce([
            kati({attributes: [dark.toJSON(), {...white.toJSON(), isActive: false}]}),
            product({id: 'off', name: 'ปิด', isActive: false}),
        ]);
        const {packTypes, products: options} = await run();
        expect(packTypes.map((p) => p.id)).toEqual(['pk-1']);
        expect(options.map((p) => [p.id, p.attributes.map((a) => a.id)])).toEqual([['kati', ['dark']]]);
    });

    it('Rule E: อ่านเฉพาะของร้านนี้', async () => {
        await run();
        expect(presets.list).toHaveBeenCalledWith('ws-1');
        expect(packs.list).toHaveBeenCalledWith('ws-1');
        expect(products.list).toHaveBeenCalledWith('ws-1');
    });
});
