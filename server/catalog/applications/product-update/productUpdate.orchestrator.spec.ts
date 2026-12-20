import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductUpdateOrchestrator} from './productUpdate.orchestrator';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {ProductNameExistError, ProductNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makeProductRepo, product} from '@/server/catalog/testing/productRepository.mock';

describe('ProductUpdateOrchestrator', () => {
    let repo: IProductRepository;
    let orchestrator: ProductUpdateOrchestrator;

    beforeEach(() => {
        repo = makeProductRepo();
        orchestrator = new ProductUpdateOrchestrator(repo);
    });

    it('Rule A: แก้ชื่อให้ซ้ำกับแป้งอื่นในร้านไม่ได้ (ไม่นับตัวเอง)', async () => {
        vi.mocked(repo.existsByName).mockResolvedValueOnce(true);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'p-1', name: 'แป้งชาไทย'})).rejects.toBeInstanceOf(ProductNameExistError);
        expect(repo.existsByName).toHaveBeenCalledWith('ws-1', 'แป้งชาไทย', 'p-1');
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('Rule D: แก้แป้งของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        vi.mocked(repo.update).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'p-other', isActive: false})).rejects.toBeInstanceOf(ProductNotFoundError);
        expect(repo.update).toHaveBeenCalledWith('p-other', 'ws-1', {isActive: false});
    });

    it('ปิดแป้ง: ส่งแค่ isActive ไม่เช็คชื่อซ้ำ', async () => {
        vi.mocked(repo.update).mockResolvedValueOnce(product({isActive: false}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', id: 'p-1', isActive: false});
        expect(result.isActive).toBe(false);
        expect(repo.existsByName).not.toHaveBeenCalled();
    });
});
