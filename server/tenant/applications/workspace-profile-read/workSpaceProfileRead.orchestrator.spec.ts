import {IResponseWorkSpaceProfile} from '@/server/tenant/applications/dto/workSpace.dto';
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpaceProfileReadOrchestrator} from './workSpaceProfileRead.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {IStorageRepository} from '@/server/tenant/domain/contracts/storage.repository';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';
import {WorkSpaceNotFoundError} from '@/server/tenant/domain/errors/workSpace.error';

const makeWorkSpaceRepo = (): IWorkSpaceRepository => ({
    create: vi.fn(),
    findByTenantId: vi.fn(),
    findById: vi.fn(),
    findTenantIdById: vi.fn(),
    update: vi.fn(),
    listByTenantId: vi.fn(),
    countByTenantId: vi.fn(),
    findManyByIds: vi.fn(),
    softDelete: vi.fn(),
});

const makeStorageRepo = (): IStorageRepository => ({
    delete: vi.fn(),
    createSignedUrl: vi.fn(),
    createSignedUrls: vi.fn(), findUploadedObject: vi.fn(), claimUpload: vi.fn(), listUnclaimedUploads: vi.fn(), purgeUnclaimedUploads: vi.fn(), // contract ของ tenant (superset) หลังรวม workSpaces เข้า tenant ใน phase 0 — workspace ไม่ได้ใช้
});

describe('WorkSpaceProfileReadOrchestrator', () => {
    let workSpaceRepo: IWorkSpaceRepository;
    let storageRepo: IStorageRepository;
    let orchestrator: WorkSpaceProfileReadOrchestrator;

    beforeEach(() => {
        workSpaceRepo = makeWorkSpaceRepo();
        storageRepo = makeStorageRepo();
        orchestrator = new WorkSpaceProfileReadOrchestrator(workSpaceRepo, storageRepo);
    });

    it('throws WorkSpaceNotFoundError when repository.findById resolves null', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute('ws-1')).rejects.toBeInstanceOf(WorkSpaceNotFoundError);
    });

    // URL ต้องถูก sign ใหม่ทุกครั้ง (หมดอายุใน 1 ชม.)
    it('Rule B: signs the logo on every read even when the workspace comes from cache', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValue(
            WorkSpaceEntity.create({
                id: 'ws-1',
                name: 'My Dorm',
                tenantId: 'tenant-1',
                logoPath: 'logos/ws-1/a.png',
                logoBucket: 'workspace',
            }),
        );
        vi.mocked(storageRepo.createSignedUrl).mockResolvedValue('https://signed.test/a.png');

        await orchestrator.execute('ws-1');
        await orchestrator.execute('ws-1');

        expect(storageRepo.createSignedUrl).toHaveBeenCalledTimes(2);
    });

    it('does not call createSignedUrl when logoPath is null', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1'}),
        );

        await orchestrator.execute('ws-1');

        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
    });

    // Rule E — ไม่ sign path ที่ไม่ใช่ของ workspace นี้ แม้จะค้างอยู่ใน DB แล้ว
    it('returns a null logoUrl for a stored path outside the workspace scope', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({
                id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1',
                logoPath: 'logos/ws-OTHER/a.png', logoBucket: 'workspace',
            }),
        );

        const result = await orchestrator.execute('ws-1');

        expect(result.logoUrl).toBeNull();
        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
    });

    it('signs an owned logo path with the workspace bucket', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({
                id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1',
                logoPath: 'logos/ws-1/a.png', logoBucket: 'workspace',
            }),
        );
        vi.mocked(storageRepo.createSignedUrl).mockResolvedValueOnce('https://signed.test/a.png');

        await orchestrator.execute('ws-1');

        expect(storageRepo.createSignedUrl).toHaveBeenCalledWith('logos/ws-1/a.png', 'workspace', 3600);
    });

    // ดู docs/fix/tenant/workspace-description-in-settings.md
    it('returns the description so the settings form can show it', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1', description: 'ใกล้มหาวิทยาลัย'}),
        );
        const result = await orchestrator.execute('ws-1');
        expect(result.description).toBe('ใกล้มหาวิทยาลัย');
    });

    // หน้า dashboard ต้องรู้ id ของ workspace ที่ render เพื่อตรวจว่า tab อื่นสลับ workspace ไปแล้วหรือยัง
    // ดู docs/fix/workspace/multi-tab-workspace-guard.md
    it('returns the workspace id so the dashboard knows which workspace it is showing', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'Dorm A', tenantId: 'tenant-1'}),
        );
        const result: IResponseWorkSpaceProfile = await orchestrator.execute('ws-1');
        expect(result.id).toBe('ws-1');
    });
});

// docs/fix/storage/client-supplied-logo-avatar-url.md — ไม่มี path = ไม่มีโลโก้ ไม่คืน URL ที่ค้างใน DB
describe('WorkSpaceProfileReadOrchestrator — stored logoUrl without a path', () => {
    it('returns a null logoUrl when only an external URL is stored', async () => {
        const workSpaceRepo = makeWorkSpaceRepo();
        const storageRepo = makeStorageRepo();
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(WorkSpaceEntity.create({
            id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1',
            logoUrl: 'https://evil.example/track.png', logoPath: null,
        }));

        const result = await new WorkSpaceProfileReadOrchestrator(workSpaceRepo, storageRepo).execute('ws-1');

        expect(result.logoUrl).toBeNull();
        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
    });
});
