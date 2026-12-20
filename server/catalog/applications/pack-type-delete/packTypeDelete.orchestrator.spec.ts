import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PackTypeDeleteOrchestrator} from './packTypeDelete.orchestrator';
import {IPackTypeRepository} from '@/server/catalog/domain/repositories/packType.repository';
import {PackTypeNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makePackTypeRepo} from '@/server/catalog/testing/packPresetRepository.mock';

describe('PackTypeDeleteOrchestrator', () => {
    let repo: IPackTypeRepository;

    beforeEach(() => {
        repo = makePackTypeRepo();
    });

    it('Rule C: ลบแพ็กที่สูตรใช้อยู่ได้ ไม่ถูกบล็อก (soft delete)', async () => {
        vi.mocked(repo.softDelete).mockResolvedValueOnce(true);
        expect(await new PackTypeDeleteOrchestrator(repo).execute({workSpaceId: 'ws-1', id: 'pk-1'})).toEqual({id: 'pk-1'});
        expect(repo.softDelete).toHaveBeenCalledWith('pk-1', 'ws-1');
    });

    it('Rule E: ลบแพ็กของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        await expect(new PackTypeDeleteOrchestrator(repo).execute({workSpaceId: 'ws-1', id: 'other'})).rejects.toBeInstanceOf(PackTypeNotFoundError);
    });
});
