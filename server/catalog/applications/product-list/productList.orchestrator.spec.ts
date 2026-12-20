import {describe, it, expect, vi} from 'vitest';
import {ProductListOrchestrator} from './productList.orchestrator';
import {attribute, makeProductRepo, product} from '@/server/catalog/testing/productRepository.mock';

describe('ProductListOrchestrator', () => {
    it('Rule B: คืนเฉพาะแป้ง/ไส้ที่ repository ส่งมา (ที่ไม่ถูกลบ) ของร้านนี้ ในรูปที่หน้าจอใช้', async () => {
        const repo = makeProductRepo();
        vi.mocked(repo.list).mockResolvedValueOnce([
            product({id: 'p-1', name: 'แป้งกะทิ', attributes: [attribute({id: 'a-1', name: 'ดาร์กช็อก'}).toJSON()]}),
        ]);
        const result = await new ProductListOrchestrator(repo).execute({workSpaceId: 'ws-1'});
        expect(repo.list).toHaveBeenCalledWith('ws-1');
        expect(result).toEqual([{
            id: 'p-1', name: 'แป้งกะทิ', price: null, isActive: true, sortOrder: 0,
            attributes: [{id: 'a-1', productId: 'p-1', groupName: 'ไส้', name: 'ดาร์กช็อก', isActive: true, sortOrder: 0}],
        }]);
    });
});
