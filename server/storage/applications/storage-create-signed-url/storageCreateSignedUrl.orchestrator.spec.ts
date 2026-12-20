import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StorageCreateSignedUrlOrchestrator} from './storageCreateSignedUrl.orchestrator';
import {StorageAccessDeniedError} from '@/server/storage/domain/errors/storage.error';
import {IStorageRepository} from '@/server/storage/domain/repositories/storage.repository';

const makeRepo = (): IStorageRepository => ({
    upload: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
    getPublicUrl: vi.fn(),
    createSignedUrl: vi.fn(),
    createSignedUrls: vi.fn(),
});

describe('StorageCreateSignedUrlOrchestrator', () => {
    let repo: IStorageRepository;
    let orchestrator: StorageCreateSignedUrlOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new StorageCreateSignedUrlOrchestrator(repo);
    });

    it('delegates to repository.createSignedUrl with the same arguments', async () => {
        vi.mocked(repo.createSignedUrl).mockResolvedValueOnce('https://signed.example/x');
        await orchestrator.execute('slips/a.png', 'platFormSlip', 3600);
        expect(repo.createSignedUrl).toHaveBeenCalledWith('slips/a.png', 'platFormSlip', 3600);
    });

    it('returns whatever the repository returns', async () => {
        vi.mocked(repo.createSignedUrl).mockResolvedValueOnce('https://signed.example/x');
        const result = await orchestrator.execute('slips/a.png', 'platFormSlip', 3600);
        expect(result).toBe('https://signed.example/x');
    });

    // Rule C — client เลือก bucket เองไม่ได้: sign ได้เฉพาะ bucket ใน allow-list
    it('refuses to sign a path in a bucket outside the allow-list', async () => {
        await expect(orchestrator.execute('x/ws-1/a.png', 'secret-bucket', 3600)).rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.createSignedUrl).not.toHaveBeenCalled();
    });
});
