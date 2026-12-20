import {describe, it, expect, vi} from 'vitest';
import {ProductHasActiveCheckOrchestrator} from './productHasActiveCheck.orchestrator';
import {makeProductRepo} from '@/server/catalog/testing/productRepository.mock';

// B2 Rule E — onboarding: มีแป้งที่เปิดอยู่อย่างน้อย 1 อย่าง (นับใน repository เฉพาะ isActive และไม่ถูกลบ)
describe('ProductHasActiveCheckOrchestrator', () => {
    it('Rule E: ไม่มีแป้งที่เปิดอยู่ = false · มี = true', async () => {
        const repo = makeProductRepo();
        const orchestrator = new ProductHasActiveCheckOrchestrator(repo);
        vi.mocked(repo.countActive).mockResolvedValueOnce(0).mockResolvedValueOnce(2);
        await expect(orchestrator.execute('ws-1')).resolves.toBe(false);
        await expect(orchestrator.execute('ws-1')).resolves.toBe(true);
        expect(repo.countActive).toHaveBeenCalledWith('ws-1');
    });
});
