import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StorageUploadOrchestrator} from './storageUpload.orchestrator';
import {IStorageRepository} from '@/server/storage/domain/repositories/storage.repository';
import {StorageEntity} from '@/server/storage/domain/entities/storage.entity';
import {IStorageObjectRepository} from '@/server/storage/domain/repositories/storageObject.repository';
import {createHash} from 'crypto';
import {
    StorageUploadError,
    StorageAccessDeniedError,
    StorageFileTooLargeError,
    StorageFileTypeNotAllowedError,
    StorageUploadRateLimitedError,
} from '@/server/storage/domain/errors/storage.error';

// ไฟล์ทดสอบต้องเป็นรูปจริง (magic bytes) เพราะ orchestrator ตรวจชนิดจาก byte — B1 docs/fix/security/b1-b3-hardening.md
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const PNG_IMAGE = {mime: 'image/png', ext: 'png'};

const makeRepo = (): IStorageRepository => ({
    upload: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
    getPublicUrl: vi.fn(),
    createSignedUrl: vi.fn(),
    createSignedUrls: vi.fn(),
});

const makeObjects = (): IStorageObjectRepository => ({
    record: vi.fn(),
    countByActorSince: vi.fn().mockResolvedValue(0),
    findByPath: vi.fn(),
    claim: vi.fn(),
    listUnclaimedBefore: vi.fn(),
    deleteUnclaimed: vi.fn(),
    deleteByPath: vi.fn(),
    deleteBefore: vi.fn(),
});

const NOW = new Date('2026-10-24T10:00:00.000Z');

const makeCommand = (overrides: Record<string, unknown> = {}) => ({
    file: new File([PNG], 'photo.png', {type: 'image/png'}),
    bucket: 'workspace',
    folder: 'logos',
    workSpaceId: 'ws-1',
    actorId: 'actor-1',
    ...overrides,
});

describe('StorageUploadOrchestrator', () => {
    let repo: IStorageRepository;
    let objects: IStorageObjectRepository;
    let orchestrator: StorageUploadOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        objects = makeObjects();
        orchestrator = new StorageUploadOrchestrator(repo, objects, () => NOW);
    });

    it('throws StorageUploadError when repository.upload returns null', async () => {
        vi.mocked(repo.upload).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(makeCommand())).rejects.toBeInstanceOf(StorageUploadError);
    });

    it('calls repository.upload with the file, bucket, folder, and a scopeId derived from workSpaceId (not client-supplied)', async () => {
        const file = new File([PNG], 'photo.png', {type: 'image/png'});
        vi.mocked(repo.upload).mockResolvedValueOnce(
            StorageEntity.create({path: 'logos/ws-1/photo.png', publicUrl: 'https://x/logos/ws-1/photo.png', bucket: 'workspace'}),
        );
        await orchestrator.execute(makeCommand({file, bucket: 'workspace', folder: 'logos', workSpaceId: 'ws-1'}));
        expect(repo.upload).toHaveBeenCalledWith(file, 'workspace', 'logos', 'ws-1', PNG_IMAGE);
    });

    it('scopes an avatar upload by actorId instead of workSpaceId', async () => {
        vi.mocked(repo.upload).mockResolvedValueOnce(
            StorageEntity.create({path: 'avatars/actor-1/photo.png', publicUrl: 'https://x/avatars/actor-1/photo.png', bucket: 'avatars'}),
        );
        await orchestrator.execute(makeCommand({bucket: 'avatars', folder: 'avatars', workSpaceId: 'ws-1', actorId: 'actor-1'}));
        expect(repo.upload).toHaveBeenCalledWith(expect.anything(), 'avatars', 'avatars', 'actor-1', PNG_IMAGE);
    });

    it('rejects the upload when the required scope id is missing from context', async () => {
        await expect(orchestrator.execute(makeCommand({bucket: 'avatars', workSpaceId: 'ws-1', actorId: undefined})))
            .rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.upload).not.toHaveBeenCalled();
    });

    // T6 — docs/fix/storage/storage-upload-folder-allow-list.md
    it('Rule A: rejects an upload whose folder points under another workspace prefix (payments/<other ws>) and writes nothing', async () => {
        await expect(orchestrator.execute(makeCommand({bucket: 'platFormSlip', folder: 'plan-purchases/ws-2', workSpaceId: 'ws-1'})))
            .rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.upload).not.toHaveBeenCalled();
    });

    it('Rule A: rejects an unknown folder for a known bucket', async () => {
        await expect(orchestrator.execute(makeCommand({bucket: 'workspace', folder: 'uploads'})))
            .rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.upload).not.toHaveBeenCalled();
    });

    it('Rule D: uploads a plan purchase slip to plan-purchases in the platform slip bucket scoped by workSpaceId', async () => {
        const file = new File([PNG], 'slip.png', {type: 'image/png'});
        vi.mocked(repo.upload).mockResolvedValueOnce(
            StorageEntity.create({path: 'plan-purchases/ws-1/slip.png', publicUrl: 'https://x/plan-purchases/ws-1/slip.png', bucket: 'platFormSlip'}),
        );
        await orchestrator.execute(makeCommand({file, bucket: 'platFormSlip', folder: 'plan-purchases', workSpaceId: 'ws-1'}));
        expect(repo.upload).toHaveBeenCalledWith(file, 'platFormSlip', 'plan-purchases', 'ws-1', PNG_IMAGE);
    });

    it('checks the folder before resolving scope and never reaches the repository', async () => {
        await expect(orchestrator.execute(makeCommand({bucket: 'avatars', folder: 'logos', actorId: undefined})))
            .rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.upload).not.toHaveBeenCalled();
    });

    it('returns the uploaded storage entity as a plain object', async () => {
        vi.mocked(repo.upload).mockResolvedValueOnce(
            StorageEntity.create({
                path: 'logos/ws-1/photo.png',
                publicUrl: 'https://x/logos/ws-1/photo.png',
                bucket: 'workspace',
                mimeType: 'image/png',
                size: 1024,
            }),
        );
        const result = await orchestrator.execute(makeCommand());
        expect(result).toEqual({
            path: 'logos/ws-1/photo.png',
            publicUrl: 'https://x/logos/ws-1/photo.png',
            bucket: 'workspace',
            mimeType: 'image/png',
            size: 1024,
        });
    });

    // B1 — docs/fix/security/b1-b3-hardening.md
    it('Rule C: stores the file with the detected extension and content type, ignoring the client name and type', async () => {
        const file = new File([JPEG], 'invoice.html', {type: 'text/html'});
        vi.mocked(repo.upload).mockResolvedValueOnce(
            StorageEntity.create({path: 'plan-purchases/ws-1/x.jpg', publicUrl: 'https://x/plan-purchases/ws-1/x.jpg', bucket: 'platFormSlip'}),
        );
        await orchestrator.execute(makeCommand({file, bucket: 'platFormSlip', folder: 'plan-purchases'}));
        expect(repo.upload).toHaveBeenCalledWith(file, 'platFormSlip', 'plan-purchases', 'ws-1', {mime: 'image/jpeg', ext: 'jpg'});
    });

    it('Rule D: does not upload a file that is not an image', async () => {
        const file = new File(['<html><script>alert(1)</script>'], 'photo.png', {type: 'image/png'});
        await expect(orchestrator.execute(makeCommand({file}))).rejects.toBeInstanceOf(StorageFileTypeNotAllowedError);
        expect(repo.upload).not.toHaveBeenCalled();
    });

    it('Rule D: does not upload a logo over the size limit', async () => {
        const big = new Uint8Array(2 * 1024 * 1024 + 1);
        big.set(PNG);
        await expect(orchestrator.execute(makeCommand({file: new File([big], 'logo.png', {type: 'image/png'})})))
            .rejects.toBeInstanceOf(StorageFileTooLargeError);
        expect(repo.upload).not.toHaveBeenCalled();
    });

    // A6 — docs/fix/security/slip-upload-abuse.md
    describe('upload limit and record (A5/A6)', () => {
        const uploaded = () => vi.mocked(repo.upload).mockResolvedValueOnce(StorageEntity.create({
            path: 'plan-purchases/ws-1/1-abc.png', publicUrl: 'https://x', bucket: 'platFormSlip', mimeType: 'image/png', size: PNG.length,
        }));
        const slipCommand = (overrides: Record<string, unknown> = {}) =>
            makeCommand({bucket: 'platFormSlip', folder: 'plan-purchases', ...overrides});

        it('Rule F: refuses an upload once the actor reached the hourly limit for the bucket, and stores nothing', async () => {
            vi.mocked(objects.countByActorSince).mockResolvedValueOnce(10);

            await expect(orchestrator.execute(slipCommand())).rejects.toBeInstanceOf(StorageUploadRateLimitedError);
            expect(repo.upload).not.toHaveBeenCalled();
            expect(objects.record).not.toHaveBeenCalled();
        });

        it('Rule F: counts the actor\'s uploads to this bucket within the last hour', async () => {
            uploaded();
            await orchestrator.execute(slipCommand());

            expect(objects.countByActorSince).toHaveBeenCalledWith('actor-1', 'platFormSlip', new Date('2026-10-24T09:00:00.000Z'));
        });

        it('Rule F: an upload without a known actor is refused (cannot be counted)', async () => {
            await expect(orchestrator.execute(slipCommand({actorId: undefined}))).rejects.toBeInstanceOf(StorageAccessDeniedError);
            expect(repo.upload).not.toHaveBeenCalled();
        });

        it('Rule F: checks the file type before counting — a rejected file never touches the record', async () => {
            await expect(orchestrator.execute(slipCommand({file: new File([new Uint8Array([1, 2, 3])], 'x.png')})))
                .rejects.toBeInstanceOf(StorageFileTypeNotAllowedError);
            expect(objects.countByActorSince).not.toHaveBeenCalled();
        });

        it('Rule G: records the stored file with the SHA-256 of its actual bytes, its scope and the uploader', async () => {
            uploaded();
            await orchestrator.execute(slipCommand());

            expect(objects.record).toHaveBeenCalledWith({
                path: 'plan-purchases/ws-1/1-abc.png', bucket: 'platFormSlip', scopeId: 'ws-1', actorId: 'actor-1',
                sha256: createHash('sha256').update(PNG).digest('hex'), size: PNG.length, mimeType: 'image/png',
            });
        });

        it('Rule G: removes the stored file again when it cannot be recorded (no unrecorded files)', async () => {
            uploaded();
            vi.mocked(objects.record).mockRejectedValueOnce(new Error('db down'));

            await expect(orchestrator.execute(slipCommand())).rejects.toThrow('db down');
            expect(repo.delete).toHaveBeenCalledWith('plan-purchases/ws-1/1-abc.png', 'platFormSlip');
        });
    });
});
