import {describe, it, expect, vi} from 'vitest';
import {PackTypeListOrchestrator} from './packTypeList.orchestrator';
import {makePackTypeRepo, packType} from '@/server/catalog/testing/packPresetRepository.mock';

describe('PackTypeListOrchestrator', () => {
    it('Rule E: อ่านเฉพาะแพ็กของร้านนี้ · คืนข้อมูลที่หน้าใช้', async () => {
        const repo = makePackTypeRepo();
        vi.mocked(repo.list).mockResolvedValueOnce([packType({isActive: false})]);
        const result = await new PackTypeListOrchestrator(repo).execute({workSpaceId: 'ws-1'});
        expect(repo.list).toHaveBeenCalledWith('ws-1');
        expect(result).toEqual([{id: 'pk-1', name: 'ถุง', ballCount: 10, price: null, isActive: false, sortOrder: 0}]);
    });
});
