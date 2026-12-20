import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductMoveOrchestrator} from './productMove.orchestrator';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {ProductNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makeProductRepo, product} from '@/server/catalog/testing/productRepository.mock';

describe('ProductMoveOrchestrator', () => {
    let repo: IProductRepository;
    let orchestrator: ProductMoveOrchestrator;

    beforeEach(() => {
        repo = makeProductRepo();
        vi.mocked(repo.list).mockResolvedValue([product({id: 'p-1', sortOrder: 0}), product({id: 'p-2', sortOrder: 1})]);
        orchestrator = new ProductMoveOrchestrator(repo);
    });

    it('Rule C: เลื่อนขึ้นสลับกับตัวก่อนหน้า (ลำดับต่อร้าน)', async () => {
        await orchestrator.execute({workSpaceId: 'ws-1', id: 'p-2', direction: 'UP'});
        expect(repo.list).toHaveBeenCalledWith('ws-1');
        expect(repo.reorder).toHaveBeenCalledWith('ws-1', [{id: 'p-2', sortOrder: 0}, {id: 'p-1', sortOrder: 1}]);
    });

    it('Rule C: ตัวบนสุดเลื่อนขึ้นไม่ได้ (ไม่เขียนอะไร)', async () => {
        await orchestrator.execute({workSpaceId: 'ws-1', id: 'p-1', direction: 'UP'});
        expect(repo.reorder).not.toHaveBeenCalled();
    });

    it('Rule D: เลื่อนแป้งของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'p-other', direction: 'DOWN'})).rejects.toBeInstanceOf(ProductNotFoundError);
        expect(repo.reorder).not.toHaveBeenCalled();
    });
});
