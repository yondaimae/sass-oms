import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StorageCreateSignedUrlsOrchestrator} from './storageCreateSignedUrls.orchestrator';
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

describe('StorageCreateSignedUrlsOrchestrator', () => {
    let repo: IStorageRepository;
    let orchestrator: StorageCreateSignedUrlsOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new StorageCreateSignedUrlsOrchestrator(repo);
    });

    it('delegates to repository.createSignedUrls with the same arguments', async () => {
        vi.mocked(repo.createSignedUrls).mockResolvedValueOnce([
            {path: 'slips/a.png', signedUrl: 'https://signed.example/a'},
        ]);
        await orchestrator.execute(['slips/a.png'], 'platFormSlip', 3600);
        expect(repo.createSignedUrls).toHaveBeenCalledWith(['slips/a.png'], 'platFormSlip', 3600);
    });

    it('returns whatever the repository returns', async () => {
        const results = [
            {path: 'slips/a.png', signedUrl: 'https://signed.example/a'},
            {path: 'slips/b.png', signedUrl: null},
        ];
        vi.mocked(repo.createSignedUrls).mockResolvedValueOnce(results);
        const result = await orchestrator.execute(['slips/a.png', 'slips/b.png'], 'platFormSlip', 3600);
        expect(result).toBe(results);
    });

    // Rule C — client เลือก bucket เองไม่ได้: sign ได้เฉพาะ bucket ใน allow-list
    it('refuses to sign a path in a bucket outside the allow-list', async () => {
        await expect(orchestrator.execute(['x/ws-1/a.png'], 'secret-bucket', 3600)).rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(repo.createSignedUrls).not.toHaveBeenCalled();
    });
});
