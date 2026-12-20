import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StorageDeleteOrchestrator} from './storageDelete.orchestrator';
import {IStorageRepository} from '@/server/storage/domain/repositories/storage.repository';
import {StorageAccessDeniedError} from '@/server/storage/domain/errors/storage.error';
import {IStorageObjectRepository} from '@/server/storage/domain/repositories/storageObject.repository';

const makeObjects = (): IStorageObjectRepository => ({
    record: vi.fn(),
    countByActorSince: vi.fn(),
    findByPath: vi.fn(),
    claim: vi.fn(),
    listUnclaimedBefore: vi.fn(),
    deleteUnclaimed: vi.fn(),
    deleteByPath: vi.fn(),
    deleteBefore: vi.fn(),
});

const makeRepo = (): IStorageRepository => ({
    upload: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
    getPublicUrl: vi.fn(),
    createSignedUrl: vi.fn(),
    createSignedUrls: vi.fn(),
});

describe('StorageDeleteOrchestrator', () => {
    let repo: IStorageRepository;
    let objects: IStorageObjectRepository;
    let orchestrator: StorageDeleteOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        objects = makeObjects();
        orchestrator = new StorageDeleteOrchestrator(repo, objects);
    });

    it('rejects deleting a path that belongs to a different workspace (cross-tenant IDOR guard)', async () => {
        const command = {path: 'workspace/ws-OTHER/logo.png', bucket: 'workspace', workSpaceId: 'ws-MINE'};

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.delete).not.toHaveBeenCalled();
    });

    it('rejects deleting another user\'s avatar even with a valid workSpaceId in context', async () => {
        const command = {path: 'avatars/actor-OTHER/photo.png', bucket: 'avatars', workSpaceId: 'ws-MINE', actorId: 'actor-MINE'};

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.delete).not.toHaveBeenCalled();
    });

    it('allows deleting a path that is namespaced under the caller\'s own workSpaceId', async () => {
        const command = {path: 'workspace/ws-MINE/logo.png', bucket: 'workspace', workSpaceId: 'ws-MINE'};

        await orchestrator.execute(command);
        expect(repo.delete).toHaveBeenCalledWith('workspace/ws-MINE/logo.png', 'workspace');
    });

    it('allows deleting an avatar namespaced under the caller\'s own actorId', async () => {
        const command = {path: 'avatars/actor-MINE/photo.png', bucket: 'avatars', actorId: 'actor-MINE'};

        await orchestrator.execute(command);
        expect(repo.delete).toHaveBeenCalledWith('avatars/actor-MINE/photo.png', 'avatars');
    });

    it('rejects when no workSpaceId is present in context for a workspace-scoped bucket', async () => {
        const command = {path: 'slips/ws-1/slip.png', bucket: 'platFormSlip'};

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.delete).not.toHaveBeenCalled();
    });

    it('propagates an error thrown by repository.delete', async () => {
        vi.mocked(repo.delete).mockRejectedValueOnce(new Error('not found'));
        const command = {path: 'logos/ws-1/logo.png', bucket: 'workspace', workSpaceId: 'ws-1'};

        await expect(orchestrator.execute(command)).rejects.toThrow('not found');
    });

    // Rule D — ลบไฟล์เก่าได้เฉพาะไฟล์ใน scope ของผู้เรียก (scopeId ต้องเป็น segment ที่ 2 พอดี)
    it('rejects a path where the caller scope id is not the second segment', async () => {
        const command = {path: 'logos/ws-OTHER/ws-MINE/logo.png', bucket: 'workspace', workSpaceId: 'ws-MINE'};

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.delete).not.toHaveBeenCalled();
    });

    it('rejects a path containing ".."', async () => {
        const command = {path: 'logos/ws-MINE/../ws-OTHER/logo.png', bucket: 'workspace', workSpaceId: 'ws-MINE'};

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.delete).not.toHaveBeenCalled();
    });

    it('rejects a legacy path with no scope segment', async () => {
        const command = {path: 'logos/ws-MINE', bucket: 'workspace', workSpaceId: 'ws-MINE'};

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.delete).not.toHaveBeenCalled();
    });

    // domain ผู้เรียก (ผ่าน Public Service) ลบสลิปใน scope ของตัวเองได้ — ไม่มี action กลางให้ client ลบตรงแล้ว ดู
    // docs/fix/storage/storage-action-permission.md
    it('deletes an in-scope slip (domain cleanup through the Public Service)', async () => {
        await orchestrator.execute({path: 'plan-purchases/ws-MINE/slip.png', bucket: 'platFormSlip', workSpaceId: 'ws-MINE'});
        expect(repo.delete).toHaveBeenCalledWith('plan-purchases/ws-MINE/slip.png', 'platFormSlip');
    });

    // A6 — ไฟล์ที่ลบแล้วไม่ค้างอยู่ในบันทึก (ไม่นับเป็นไฟล์ค้างให้ job เก็บกวาดอีก) docs/fix/security/slip-upload-abuse.md
    it('removes the file\'s record after deleting it', async () => {
        await orchestrator.execute({path: 'logos/ws-1/logo.png', bucket: 'workspace', workSpaceId: 'ws-1'});
        expect(objects.deleteByPath).toHaveBeenCalledWith('logos/ws-1/logo.png', 'workspace');
    });

    it('keeps the record when the file itself could not be deleted', async () => {
        vi.mocked(repo.delete).mockRejectedValueOnce(new Error('not found'));
        await expect(orchestrator.execute({path: 'logos/ws-1/logo.png', bucket: 'workspace', workSpaceId: 'ws-1'})).rejects.toThrow();
        expect(objects.deleteByPath).not.toHaveBeenCalled();
    });
});
