import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductAttributeMoveOrchestrator} from './productAttributeMove.orchestrator';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {ProductAttributeNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {attribute, makeProductRepo} from '@/server/catalog/testing/productRepository.mock';

describe('ProductAttributeMoveOrchestrator', () => {
    let repo: IProductRepository;
    let orchestrator: ProductAttributeMoveOrchestrator;

    beforeEach(() => {
        repo = makeProductRepo();
        orchestrator = new ProductAttributeMoveOrchestrator(repo);
    });

    it('Rule C: ลำดับไส้ต่อแป้ง — เลื่อนลงสลับกับไส้ถัดไปของแป้งเดียวกัน', async () => {
        vi.mocked(repo.findAttributeById).mockResolvedValueOnce(attribute({id: 'a-1', sortOrder: 0}));
        vi.mocked(repo.listAttributes).mockResolvedValueOnce([attribute({id: 'a-1', sortOrder: 0}), attribute({id: 'a-2', sortOrder: 1})]);
        await orchestrator.execute({workSpaceId: 'ws-1', id: 'a-1', direction: 'DOWN'});
        expect(repo.listAttributes).toHaveBeenCalledWith('p-1', 'ws-1');
        expect(repo.reorderAttributes).toHaveBeenCalledWith('ws-1', [{id: 'a-2', sortOrder: 0}, {id: 'a-1', sortOrder: 1}]);
    });

    it('Rule D: เลื่อนไส้ของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        vi.mocked(repo.findAttributeById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'a-other', direction: 'UP'})).rejects.toBeInstanceOf(ProductAttributeNotFoundError);
        expect(repo.reorderAttributes).not.toHaveBeenCalled();
    });
});
