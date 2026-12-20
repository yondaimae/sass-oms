import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PackTypeUpdateOrchestrator} from './packTypeUpdate.orchestrator';
import {IPackTypeRepository} from '@/server/catalog/domain/repositories/packType.repository';
import {PackTypeNameExistError, PackTypeNotFoundError} from '@/server/catalog/domain/errors/catalog.error';
import {makePackTypeRepo, packType} from '@/server/catalog/testing/packPresetRepository.mock';

describe('PackTypeUpdateOrchestrator', () => {
    let repo: IPackTypeRepository;
    let orchestrator: PackTypeUpdateOrchestrator;

    beforeEach(() => {
        repo = makePackTypeRepo();
        orchestrator = new PackTypeUpdateOrchestrator(repo);
    });

    it('Rule A: แก้ชื่อซ้ำแพ็กอื่นในร้านไม่ได้ (ไม่นับตัวเอง)', async () => {
        vi.mocked(repo.existsByName).mockResolvedValueOnce(true);
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'pk-1', name: 'กล่อง'})).rejects.toBeInstanceOf(PackTypeNameExistError);
        expect(repo.existsByName).toHaveBeenCalledWith('ws-1', 'กล่อง', 'pk-1');
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('Rule C: เปลี่ยนขนาด/ปิดแพ็กได้เสมอ แม้สูตรใช้อยู่ (ไม่บล็อก — สูตรขึ้น "ต้องแก้" ตอนอ่าน)', async () => {
        vi.mocked(repo.update).mockResolvedValueOnce(packType({ballCount: 20, isActive: false}));
        const result = await orchestrator.execute({workSpaceId: 'ws-1', id: 'pk-1', ballCount: 20, isActive: false});
        expect(repo.update).toHaveBeenCalledWith('pk-1', 'ws-1', {ballCount: 20, isActive: false});
        expect(result.ballCount).toBe(20);
    });

    it('Rule E: แก้แพ็กของร้านอื่นไม่ได้ (ไม่พบ)', async () => {
        await expect(orchestrator.execute({workSpaceId: 'ws-1', id: 'other', isActive: false})).rejects.toBeInstanceOf(PackTypeNotFoundError);
        expect(repo.update).toHaveBeenCalledWith('other', 'ws-1', {isActive: false});
    });
});
