import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductDeleteOrchestrator} from './productDelete.orchestrator';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {ProductNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makeProductRepo} from '@/server/catalog/testing/productRepository.mock';

describe('ProductDeleteOrchestrator', () => {
    let repo: IProductRepository;
    let orchestrator: ProductDeleteOrchestrator;

    beforeEach(() => {
        repo = makeProductRepo();
        orchestrator = new ProductDeleteOrchestrator(repo);
    });

    it('Rule B: ลบแป้ง = soft delete และไส้ของแป้งนั้นถูก soft delete ตาม', async () => {
        vi.mocked(repo.softDeleteWithAttributes).mockResolvedValueOnce(true);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'p-1'})).resolves.toEqual({id: 'p-1'});
        expect(repo.softDeleteWithAttributes).toHaveBeenCalledWith('p-1', 'ws-1');
    });

    it('Rule D: ลบแป้งของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        vi.mocked(repo.softDeleteWithAttributes).mockResolvedValueOnce(false);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'p-other'})).rejects.toBeInstanceOf(ProductNotFoundError);
    });
});
