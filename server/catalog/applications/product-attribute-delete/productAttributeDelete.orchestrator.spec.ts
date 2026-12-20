import {describe, it, expect, vi} from 'vitest';
import {ProductAttributeDeleteOrchestrator} from './productAttributeDelete.orchestrator';
import {ProductAttributeNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makeProductRepo} from '@/server/catalog/testing/productRepository.mock';

describe('ProductAttributeDeleteOrchestrator', () => {
    it('Rule B: ลบไส้ = soft delete', async () => {
        const repo = makeProductRepo();
        vi.mocked(repo.softDeleteAttribute).mockResolvedValueOnce(true);
        await expect(new ProductAttributeDeleteOrchestrator(repo).execute({workSpaceId: 'ws-1', id: 'a-1'})).resolves.toEqual({id: 'a-1'});
        expect(repo.softDeleteAttribute).toHaveBeenCalledWith('a-1', 'ws-1');
    });

    it('Rule D: ลบไส้ของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        const repo = makeProductRepo();
        await expect(new ProductAttributeDeleteOrchestrator(repo).execute({workSpaceId: 'ws-1', id: 'a-other'}))
            .rejects.toBeInstanceOf(ProductAttributeNotFoundError);
    });
});
