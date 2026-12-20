import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PresetUpdateOrchestrator} from './presetUpdate.orchestrator';
import {IPresetRepository} from '@/server/catalog/domain/repositories/preset.repository';
import {IPackTypeRepository} from '@/server/catalog/domain/repositories/packType.repository';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {
    PresetBallCountMismatchError,
    PresetNameExistError,
    PresetNotFoundError,
} from '@/server/catalog/domain/errors/catalog.error';
import {makePackTypeRepo, makePresetRepo, packType, preset} from '@/server/catalog/testing/packPresetRepository.mock';
import {attribute, makeProductRepo, product} from '@/server/catalog/testing/productRepository.mock';

const kati = product({id: 'kati', attributes: [attribute({id: 'dark', productId: 'kati'}).toJSON(), attribute({id: 'white', productId: 'kati', name: 'ไวท์ช็อก'}).toJSON()]});
const items = [{productId: 'kati', productAttributeId: 'dark', ballCount: 12}, {productId: 'kati', productAttributeId: 'white', ballCount: 8}];

describe('PresetUpdateOrchestrator', () => {
    let presets: IPresetRepository;
    let packs: IPackTypeRepository;
    let products: IProductRepository;
    let orchestrator: PresetUpdateOrchestrator;

    beforeEach(() => {
        presets = makePresetRepo();
        packs = makePackTypeRepo();
        products = makeProductRepo();
        vi.mocked(presets.findById).mockResolvedValue(preset());
        vi.mocked(presets.update).mockResolvedValue(preset());
        vi.mocked(packs.findById).mockResolvedValue(packType({id: 'pk-2', name: 'กล่อง', ballCount: 20}));
        vi.mocked(products.list).mockResolvedValue([kati]);
        orchestrator = new PresetUpdateOrchestrator(presets, packs, products);
    });

    it('แก้สูตร = แทนรายการทั้งชุด (ส่งชุดใหม่ทั้งชุดให้ repository ในคำสั่งเดียว)', async () => {
        await orchestrator.execute({workSpaceId: 'ws-1', id: 'ps-1', name: 'กะทิกล่อง', packTypeId: 'pk-2', items});
        expect(presets.update).toHaveBeenCalledWith('ps-1', 'ws-1', {
            name: 'กะทิกล่อง',
            packTypeId: 'pk-2',
            items: [
                {productId: 'kati', productAttributeId: 'dark', ballCount: 12, sortOrder: 0},
                {productId: 'kati', productAttributeId: 'white', ballCount: 8, sortOrder: 1},
            ],
        });
    });

    it('Rule B: แก้แล้วยอดไม่เท่าขนาดแพ็ก บันทึกไม่ได้', async () => {
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'ps-1', packTypeId: 'pk-2', items: items.slice(0, 1)}))
            .rejects.toBeInstanceOf(PresetBallCountMismatchError);
        expect(presets.update).not.toHaveBeenCalled();
    });

    it('Rule A: แก้ชื่อซ้ำสูตรอื่นไม่ได้ (ไม่นับตัวเอง)', async () => {
        vi.mocked(presets.existsByName).mockResolvedValueOnce(true);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'ps-1', name: 'ซ้ำ'})).rejects.toBeInstanceOf(PresetNameExistError);
        expect(presets.existsByName).toHaveBeenCalledWith('ws-1', 'ซ้ำ', 'ps-1');
    });

    it('Rule C: เปิด/ปิดหรือแก้ชื่ออย่างเดียว ไม่ตรวจรายการ (สูตรที่ "ต้องแก้" ยังเปิด/ปิด/เปลี่ยนชื่อได้)', async () => {
        await orchestrator.execute({workSpaceId: 'ws-1', id: 'ps-1', isActive: false});
        expect(presets.update).toHaveBeenCalledWith('ps-1', 'ws-1', {isActive: false});
        expect(products.list).not.toHaveBeenCalled();
    });

    it('Rule E: แก้สูตรของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        vi.mocked(presets.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'other', packTypeId: 'pk-2', items}))
            .rejects.toBeInstanceOf(PresetNotFoundError);
        expect(presets.findById).toHaveBeenCalledWith('other', 'ws-1');
        expect(presets.update).not.toHaveBeenCalled();

        vi.mocked(presets.update).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'other', isActive: true})).rejects.toBeInstanceOf(PresetNotFoundError);
    });
});
