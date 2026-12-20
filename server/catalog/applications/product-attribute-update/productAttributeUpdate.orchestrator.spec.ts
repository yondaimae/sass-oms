import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductAttributeUpdateOrchestrator} from './productAttributeUpdate.orchestrator';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {ProductAttributeNameExistError, ProductAttributeNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {attribute, makeProductRepo} from '@/server/catalog/testing/productRepository.mock';

describe('ProductAttributeUpdateOrchestrator', () => {
    let repo: IProductRepository;
    let orchestrator: ProductAttributeUpdateOrchestrator;

    beforeEach(() => {
        repo = makeProductRepo();
        vi.mocked(repo.findAttributeById).mockResolvedValue(attribute());
        orchestrator = new ProductAttributeUpdateOrchestrator(repo);
    });

    it('Rule A: แก้ชื่อไส้ให้ซ้ำกับไส้อื่นในแป้งเดียวกันไม่ได้ (ไม่นับตัวเอง)', async () => {
        vi.mocked(repo.existsAttributeByName).mockResolvedValueOnce(true);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'a-1', name: 'ไวท์ช็อก'})).rejects.toBeInstanceOf(ProductAttributeNameExistError);
        expect(repo.existsAttributeByName).toHaveBeenCalledWith('p-1', 'ws-1', 'ไส้', 'ไวท์ช็อก', 'a-1');
        expect(repo.updateAttribute).not.toHaveBeenCalled();
    });

    it('Rule D: แก้ไส้ของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        vi.mocked(repo.findAttributeById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'a-other', isActive: false})).rejects.toBeInstanceOf(ProductAttributeNotFoundError);
        expect(repo.findAttributeById).toHaveBeenCalledWith('a-other', 'ws-1');
        expect(repo.updateAttribute).not.toHaveBeenCalled();
    });

    it('ปิดไส้: ส่งแค่ isActive', async () => {
        vi.mocked(repo.updateAttribute).mockResolvedValueOnce(attribute({isActive: false}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', id: 'a-1', isActive: false});
        expect(result.isActive).toBe(false);
        expect(repo.updateAttribute).toHaveBeenCalledWith('a-1', 'ws-1', {isActive: false});
        expect(repo.existsAttributeByName).not.toHaveBeenCalled();
    });
});
