import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductCreateOrchestrator} from './productCreate.orchestrator';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {ProductNameExistError} from '@/server/catalog/domain/errors/catalog.error';
import {makeProductRepo} from '@/server/catalog/testing/productRepository.mock';

// B2 Rule A (ชื่อ) · Rule C (ลำดับ)
describe('ProductCreateOrchestrator', () => {
    let repo: IProductRepository;
    let orchestrator: ProductCreateOrchestrator;

    beforeEach(() => {
        repo = makeProductRepo();
        orchestrator = new ProductCreateOrchestrator(repo);
    });

    it('Rule A: เพิ่มแป้งชื่อซ้ำกับแป้งที่ยังไม่ถูกลบในร้านเดียวกันไม่ได้', async () => {
        vi.mocked(repo.existsByName).mockResolvedValueOnce(true);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', name: 'แป้งกะทิ'})).rejects.toBeInstanceOf(ProductNameExistError);
        expect(repo.existsByName).toHaveBeenCalledWith('ws-1', 'แป้งกะทิ', undefined);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule A: ชื่อที่ถูกลบแล้วใช้ใหม่ได้ (เช็คซ้ำเฉพาะแป้งที่ยังไม่ถูกลบ)', async () => {
        vi.mocked(repo.existsByName).mockResolvedValueOnce(false);
        const result = await orchestrator.execute({workSpaceId: 'ws-1', name: 'แป้งกะทิ'});
        expect(result.name).toBe('แป้งกะทิ');
        expect(repo.create).toHaveBeenCalledOnce();
    });

    it('Rule C: แป้งใหม่ต่อท้ายลำดับเสมอ และเปิดขายตั้งแต่แรก', async () => {
        vi.mocked(repo.maxSortOrder).mockResolvedValueOnce(3);
        const result = await orchestrator.execute({workSpaceId: 'ws-1', name: 'แป้งชาไทย', price: null});
        expect(result.toJSON()).toMatchObject({workSpaceId: 'ws-1', sortOrder: 4, isActive: true, price: null});
        expect(repo.maxSortOrder).toHaveBeenCalledWith('ws-1');
    });
});
