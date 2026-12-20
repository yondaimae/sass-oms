import {describe, it, expect, vi} from 'vitest';
import {PackTypeHasActiveCheckOrchestrator} from './packTypeHasActiveCheck.orchestrator';
import {makePackTypeRepo} from '@/server/catalog/testing/packPresetRepository.mock';

// B3 Rule F — onboarding: ต้องมีแพ็กที่เปิดอยู่และไม่ถูกลบอย่างน้อย 1 แบบ
describe('PackTypeHasActiveCheckOrchestrator', () => {
    it('Rule F: ไม่มีแพ็กที่เปิดอยู่ = false · มี ≥ 1 = true', async () => {
        const repo = makePackTypeRepo();
        const orchestrator = new PackTypeHasActiveCheckOrchestrator(repo);
        expect(await orchestrator.execute('ws-1')).toBe(false);
        vi.mocked(repo.countActive).mockResolvedValueOnce(2);
        expect(await orchestrator.execute('ws-1')).toBe(true);
        expect(repo.countActive).toHaveBeenCalledWith('ws-1');
    });
});
