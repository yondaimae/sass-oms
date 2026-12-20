import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PresetCreateOrchestrator} from './presetCreate.orchestrator';
import {IPresetRepository} from '@/server/catalog/domain/repositories/preset.repository';
import {IPackTypeRepository} from '@/server/catalog/domain/repositories/packType.repository';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {
    PresetBallCountMismatchError,
    PresetDuplicateItemError,
    PresetItemUnavailableError,
    PresetNameExistError,
    PresetPackTypeUnavailableError,
} from '@/server/catalog/domain/errors/catalog.error';
import {makePackTypeRepo, makePresetRepo, packType} from '@/server/catalog/testing/packPresetRepository.mock';
import {attribute, makeProductRepo, product} from '@/server/catalog/testing/productRepository.mock';

// B3 — docs/feature/bakery/B3-pack-types-presets.md กติกา 1, 3, 5, 8
const fillings = ['dark', 'white', 'raisin', 'pine', 'floss'];
const kati = product({id: 'kati', attributes: fillings.map((id, i) => attribute({id, productId: 'kati', name: id, sortOrder: i}).toJSON())});
const mixed = fillings.map((id) => ({productId: 'kati', productAttributeId: id, ballCount: 2}));
const command = {workSpaceId: 'ws-1', name: 'กะทิคละไส้ 1 ถุง', packTypeId: 'pk-1', items: mixed};

describe('PresetCreateOrchestrator', () => {
    let presets: IPresetRepository;
    let packs: IPackTypeRepository;
    let products: IProductRepository;
    let orchestrator: PresetCreateOrchestrator;

    beforeEach(() => {
        presets = makePresetRepo();
        packs = makePackTypeRepo();
        products = makeProductRepo();
        vi.mocked(packs.findById).mockResolvedValue(packType({ballCount: 10}));
        vi.mocked(products.list).mockResolvedValue([kati]);
        orchestrator = new PresetCreateOrchestrator(presets, packs, products);
    });

    it('Rule B: บันทึกสูตรได้เมื่อจำนวนลูกรวมเท่าขนาดแพ็กพอดี', async () => {
        vi.mocked(presets.maxSortOrder).mockResolvedValueOnce(0);
        const result = await orchestrator.execute(command);
        const saved = vi.mocked(presets.create).mock.calls[0][0].toJSON();
        expect(saved).toMatchObject({workSpaceId: 'ws-1', name: 'กะทิคละไส้ 1 ถุง', packTypeId: 'pk-1', isActive: true, sortOrder: 1});
        expect(saved.items.map((item) => [item.productAttributeId, item.ballCount, item.sortOrder]))
            .toEqual(fillings.map((id, i) => [id, 2, i]));
        expect(result.id).toBe('ps-new');
    });

    it('Rule B: ขาดหรือเกินแม้ 1 ลูก บันทึกไม่ได้', async () => {
        const short = mixed.map((item, i) => i === 0 ? {...item, ballCount: 1} : item);
        await expect(orchestrator.execute({...command, items: short})).rejects.toBeInstanceOf(PresetBallCountMismatchError);
        const over = [...mixed.slice(0, 4), {...mixed[4], ballCount: 3}];
        await expect(orchestrator.execute({...command, items: over})).rejects.toBeInstanceOf(PresetBallCountMismatchError);
        expect(presets.create).not.toHaveBeenCalled();
    });

    it('Rule A: ชื่อสูตรซ้ำในร้านไม่ได้', async () => {
        vi.mocked(presets.existsByName).mockResolvedValueOnce(true);
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(PresetNameExistError);
        expect(presets.existsByName).toHaveBeenCalledWith('ws-1', 'กะทิคละไส้ 1 ถุง', undefined);
        expect(presets.create).not.toHaveBeenCalled();
    });

    it('Rule C: เลือกแพ็กที่ปิดอยู่ตอนบันทึกไม่ได้', async () => {
        vi.mocked(packs.findById).mockResolvedValueOnce(packType({isActive: false}));
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(PresetPackTypeUnavailableError);
    });

    it('Rule D: คู่แป้ง/ไส้ซ้ำในสูตรเดียวไม่ได้', async () => {
        const dup = [{productId: 'kati', productAttributeId: 'dark', ballCount: 5}, {productId: 'kati', productAttributeId: 'dark', ballCount: 5}];
        await expect(orchestrator.execute({...command, items: dup})).rejects.toBeInstanceOf(PresetDuplicateItemError);
    });

    it('Rule E: สูตรอ้างแป้ง/ไส้/แพ็กของร้านอื่นไม่ได้', async () => {
        // แพ็กของร้านอื่น — findById ผูก workSpaceId ของผู้เรียก จึงไม่พบ
        vi.mocked(packs.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({...command, packTypeId: 'other-pack'})).rejects.toBeInstanceOf(PresetPackTypeUnavailableError);
        expect(packs.findById).toHaveBeenLastCalledWith('other-pack', 'ws-1');

        // แป้ง/ไส้ของร้านอื่นไม่อยู่ในรายการแป้งของร้านนี้
        await expect(orchestrator.execute({...command, items: [{productId: 'other-product', productAttributeId: null, ballCount: 10}]}))
            .rejects.toBeInstanceOf(PresetItemUnavailableError);
        await expect(orchestrator.execute({...command, items: [{productId: 'kati', productAttributeId: 'other-filling', ballCount: 10}]}))
            .rejects.toBeInstanceOf(PresetItemUnavailableError);
        expect(products.list).toHaveBeenCalledWith('ws-1');
        expect(presets.create).not.toHaveBeenCalled();
    });
});
