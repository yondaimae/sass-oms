import {describe, it, expect, vi, beforeEach} from 'vitest';
import {WorkSpaceProfileUpdateOrchestrator} from './workSpaceProfileUpdate.orchestrator';
import {IWorkSpaceRepository} from '@/server/tenant/domain/repositories/workSpace.repository';
import {IStorageRepository} from '@/server/tenant/domain/contracts/storage.repository';
import {WorkSpaceEntity} from '@/server/tenant/domain/entities/workSpace.entity';
import {WorkSpaceLogoInvalidError, WorkSpaceNotFoundError, WorkSpaceProfileUpdateError} from '@/server/tenant/domain/errors/workSpace.error';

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

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    workSpaceId: 'ws-1',
    name: 'My Dorm',
    logoUrl: 'https://storage.test/logos/ws-1/new.png',
    logoPath: 'logos/ws-1/new.png',
    logoBucket: 'workspace',
    address: '123 Main St',
    mobile: '0812345678',
    phone: '',
    ...overrides,
});

describe('WorkSpaceProfileUpdateOrchestrator', () => {
    let workSpaceRepo: IWorkSpaceRepository;
    let storageRepo: IStorageRepository;
    let orchestrator: WorkSpaceProfileUpdateOrchestrator;

    beforeEach(() => {
        workSpaceRepo = makeWorkSpaceRepo();
        storageRepo = makeStorageRepo();
        orchestrator = new WorkSpaceProfileUpdateOrchestrator(workSpaceRepo, storageRepo);
    });

    it('throws WorkSpaceNotFoundError when the workspace does not exist', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(WorkSpaceNotFoundError);
        expect(workSpaceRepo.update).not.toHaveBeenCalled();
    });

    it('throws WorkSpaceProfileUpdateError when repository.update returns null', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'Old Name', tenantId: 'tenant-1'}),
        );
        vi.mocked(workSpaceRepo.update).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(WorkSpaceProfileUpdateError);
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('deletes the previous logo file when a new logo replaces it', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({
                id: 'ws-1',
                name: 'Old Name',
                tenantId: 'tenant-1',
                logoPath: 'logos/ws-1/old.png',
                logoBucket: 'workspace',
            }),
        );
        vi.mocked(workSpaceRepo.update).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1'}),
        );
        await orchestrator.execute(makeCommand());
        expect(storageRepo.delete).toHaveBeenCalledWith('logos/ws-1/old.png', 'workspace');
    });

    it('does not delete the logo when it is unchanged', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({
                id: 'ws-1',
                name: 'Old Name',
                tenantId: 'tenant-1',
                logoPath: 'logos/ws-1/new.png',
                logoBucket: 'workspace',
            }),
        );
        vi.mocked(workSpaceRepo.update).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1'}),
        );
        await orchestrator.execute(makeCommand());
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('does not fail the update when deleting the previous logo throws', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({
                id: 'ws-1',
                name: 'Old Name',
                tenantId: 'tenant-1',
                logoPath: 'logos/ws-1/old.png',
                logoBucket: 'workspace',
            }),
        );
        const updated = WorkSpaceEntity.create({id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1'});
        vi.mocked(workSpaceRepo.update).mockResolvedValueOnce(updated);
        vi.mocked(storageRepo.delete).mockRejectedValueOnce(new Error('storage unavailable'));

        await expect(orchestrator.execute(makeCommand())).resolves.toBe(updated);
    });

    // Rule B — บันทึก logo path ของ workspace อื่นไม่ได้ แต่ path เดิมใน DB บันทึกซ้ำได้
    it('rejects saving a logo path from another workspace', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'Old Name', tenantId: 'tenant-1'}),
        );
        await expect(orchestrator.execute(makeCommand({logoPath: 'logos/ws-OTHER/x.png'})))
            .rejects.toBeInstanceOf(WorkSpaceLogoInvalidError);
        expect(workSpaceRepo.update).not.toHaveBeenCalled();
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    it('rejects saving a file from another feature folder as the logo', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'Old Name', tenantId: 'tenant-1'}),
        );
        await expect(orchestrator.execute(makeCommand({logoPath: 'payment-method/ws-1/qr.png'})))
            .rejects.toBeInstanceOf(WorkSpaceLogoInvalidError);
    });

    it('keeps an unchanged logo path', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({
                id: 'ws-1', name: 'Old Name', tenantId: 'tenant-1',
                logoPath: 'logos/legacy.png', logoBucket: 'workspace',
            }),
        );
        const updated = WorkSpaceEntity.create({id: 'ws-1', name: 'My Dorm', tenantId: 'tenant-1'});
        vi.mocked(workSpaceRepo.update).mockResolvedValueOnce(updated);

        await expect(orchestrator.execute(makeCommand({logoPath: 'logos/legacy.png'}))).resolves.toBe(updated);
        expect(storageRepo.delete).not.toHaveBeenCalled();
    });

    // wiring
    it('deletes the previous logo through the storage contract', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({
                id: 'ws-1', name: 'Old Name', tenantId: 'tenant-1',
                logoPath: 'logos/ws-1/old.png', logoBucket: 'workspace',
            }),
        );
        vi.mocked(workSpaceRepo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand({logoPath: null, logoUrl: null}));

        expect(storageRepo.delete).toHaveBeenCalledWith('logos/ws-1/old.png', 'workspace');
    });

    // ดู docs/fix/tenant/workspace-description-in-settings.md
    it('Rule A: saves the description together with the rest of the workspace info', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'Old Name', tenantId: 'tenant-1', description: 'old'}),
        );
        vi.mocked(workSpaceRepo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand({logoPath: null, logoUrl: null, description: 'หอพักใกล้มหาวิทยาลัย'}));

        const saved = vi.mocked(workSpaceRepo.update).mock.calls[0][0];
        expect(saved.toJSON().description).toBe('หอพักใกล้มหาวิทยาลัย');
        expect(saved.toJSON().address).toBe('123 Main St');
    });

    it('Rule B: clears the description when the form sends it empty', async () => {
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(
            WorkSpaceEntity.create({id: 'ws-1', name: 'Old Name', tenantId: 'tenant-1', description: 'old'}),
        );
        vi.mocked(workSpaceRepo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand({logoPath: null, logoUrl: null, description: null}));

        expect(vi.mocked(workSpaceRepo.update).mock.calls[0][0].toJSON().description).toBeNull();
    });
});

// docs/fix/storage/client-supplied-logo-avatar-url.md — URL ของโลโก้ไม่มาจาก client
describe('WorkSpaceProfileUpdateOrchestrator — client-supplied logoUrl', () => {
    it('ignores a logoUrl sent by the client and keeps the stored value', async () => {
        const workSpaceRepo = makeWorkSpaceRepo();
        const orchestrator = new WorkSpaceProfileUpdateOrchestrator(workSpaceRepo, makeStorageRepo());
        vi.mocked(workSpaceRepo.findById).mockResolvedValueOnce(WorkSpaceEntity.create({
            id: 'ws-1', name: 'Old Name', tenantId: 'tenant-1',
            logoUrl: 'stored-value', logoPath: 'logos/ws-1/old.png', logoBucket: 'workspace',
        }));
        vi.mocked(workSpaceRepo.update).mockImplementationOnce(async (entity) => entity);

        await orchestrator.execute(makeCommand({logoUrl: 'https://evil.example/track.png'}));

        const saved = vi.mocked(workSpaceRepo.update).mock.calls[0][0];
        expect(saved.logoUrl).toBe('stored-value');
    });
});
