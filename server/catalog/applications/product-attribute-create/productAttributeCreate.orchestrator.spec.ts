import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProductAttributeCreateOrchestrator} from './productAttributeCreate.orchestrator';
import {IProductRepository} from '@/server/catalog/domain/repositories/product.repository';
import {ProductAttributeNameExistError, ProductNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makeProductRepo, product} from '@/server/catalog/testing/productRepository.mock';

const command = {workSpaceId: 'ws-1', productId: 'p-1', name: 'ดาร์กช็อก'};

describe('ProductAttributeCreateOrchestrator', () => {
    let repo: IProductRepository;
    let orchestrator: ProductAttributeCreateOrchestrator;

    beforeEach(() => {
        repo = makeProductRepo();
        vi.mocked(repo.findById).mockResolvedValue(product());
        orchestrator = new ProductAttributeCreateOrchestrator(repo);
    });

    it('Rule A: ไส้ชื่อซ้ำในแป้งเดียวกันไม่ได้ แต่ซ้ำข้ามแป้งได้ (ดาร์กช็อกมีทั้งกะทิและชาไทย)', async () => {
        vi.mocked(repo.existsAttributeByName).mockResolvedValueOnce(true);
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(ProductAttributeNameExistError);
        expect(repo.existsAttributeByName).toHaveBeenLastCalledWith('p-1', 'ws-1', 'ไส้', 'ดาร์กช็อก', undefined);

        // แป้งอื่น (ชาไทย) — เช็คซ้ำด้วย productId ของแป้งนั้น จึงไม่ชนดาร์กช็อกของกะทิ
        vi.mocked(repo.findById).mockResolvedValueOnce(product({id: 'p-2', name: 'แป้งชาไทย'}));
        const result = await orchestrator.execute({...command, productId: 'p-2'});
        expect(repo.existsAttributeByName).toHaveBeenLastCalledWith('p-2', 'ws-1', 'ไส้', 'ดาร์กช็อก', undefined);
        expect(result.toJSON()).toMatchObject({productId: 'p-2', name: 'ดาร์กช็อก'});
    });

    it('Rule C: ไส้ใหม่ต่อท้ายลำดับของแป้งนั้น', async () => {
        vi.mocked(repo.maxAttributeSortOrder).mockResolvedValueOnce(4);
        const result = await orchestrator.execute(command);
        expect(result.toJSON()).toMatchObject({sortOrder: 5, isActive: true, workSpaceId: 'ws-1'});
        expect(repo.maxAttributeSortOrder).toHaveBeenCalledWith('p-1', 'ws-1');
    });

    it('Rule D: เพิ่มไส้ให้แป้งของร้านอื่นไม่ได้ (ไม่พบแป้ง)', async () => {
        vi.mocked(repo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(ProductNotFoundError);
        expect(repo.findById).toHaveBeenCalledWith('p-1', 'ws-1');
        expect(repo.createAttribute).not.toHaveBeenCalled();
    });

    // B3 Rule G — groupName เป็น "ไส้" เสมอ (server ใส่เอง) แม้ command มีค่าอื่นติดมา
    it('Rule G: สร้างไส้ groupName เป็น ไส้ เสมอ client ส่งมาก็ไม่ใช้', async () => {
        const result = await orchestrator.execute({...command, groupName: 'ขนาด'} as never);
        expect(result.groupName).toBe('ไส้');
        expect(repo.existsAttributeByName).toHaveBeenLastCalledWith('p-1', 'ws-1', 'ไส้', 'ดาร์กช็อก', undefined);
        expect(vi.mocked(repo.createAttribute).mock.calls[0][0].groupName).toBe('ไส้');
    });
});
