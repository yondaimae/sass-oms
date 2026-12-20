import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PackTypeCreateOrchestrator} from './packTypeCreate.orchestrator';
import {IPackTypeRepository} from '@/server/catalog/domain/repositories/packType.repository';
import {PackTypeNameExistError} from '@/server/catalog/domain/errors/catalog.error';
import {makePackTypeRepo} from '@/server/catalog/testing/packPresetRepository.mock';

const command = {workSpaceId: 'ws-1', name: 'ถุง', ballCount: 10};

describe('PackTypeCreateOrchestrator', () => {
    let repo: IPackTypeRepository;
    let orchestrator: PackTypeCreateOrchestrator;

    beforeEach(() => {
        repo = makePackTypeRepo();
        orchestrator = new PackTypeCreateOrchestrator(repo);
    });

    it('Rule A: ชื่อแพ็กซ้ำในร้านไม่ได้ ไม่สนตัวพิมพ์', async () => {
        vi.mocked(repo.existsByName).mockResolvedValueOnce(true);
        await expect(orchestrator.execute({...command, name: 'ถุง'})).rejects.toBeInstanceOf(PackTypeNameExistError);
        expect(repo.existsByName).toHaveBeenCalledWith('ws-1', 'ถุง', undefined);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule A: ชื่อที่ลบแล้วใช้ใหม่ได้ (เช็คซ้ำเฉพาะที่ไม่ถูกลบ — repository) · แพ็กใหม่เปิดอยู่และต่อท้ายลำดับ', async () => {
        vi.mocked(repo.maxSortOrder).mockResolvedValueOnce(2);
        const result = await orchestrator.execute(command);
        expect(result.toJSON()).toMatchObject({workSpaceId: 'ws-1', name: 'ถุง', ballCount: 10, price: null, isActive: true, sortOrder: 3});
    });
});
