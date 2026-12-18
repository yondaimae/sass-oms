import {describe, it, expect, vi} from 'vitest';
import {StorageObjectFindOrchestrator} from './storageObjectFind.orchestrator';

// A5 — domain อื่นขอ SHA-256/scope ของไฟล์ที่อัปโหลดผ่าน server (docs/fix/security/slip-upload-abuse.md)
describe('StorageObjectFindOrchestrator', () => {
    it('returns only the hash, scope and claim time of a recorded file', async () => {
        const repo = {findByPath: vi.fn().mockResolvedValue({
            path: 'p', bucket: 'b', scopeId: 'ws-1', actorId: 'actor-1', sha256: 'h', size: 1, mimeType: 'image/png',
            createdAt: new Date(0), claimedAt: null,
        })};
        const result = await new StorageObjectFindOrchestrator(repo as never).execute({path: 'p', bucket: 'b'});

        expect(repo.findByPath).toHaveBeenCalledWith('p', 'b');
        expect(result).toEqual({sha256: 'h', scopeId: 'ws-1', claimedAt: null});
    });

    it('returns null for a file that was never uploaded through the server', async () => {
        const repo = {findByPath: vi.fn().mockResolvedValue(null)};
        expect(await new StorageObjectFindOrchestrator(repo as never).execute({path: 'p', bucket: 'b'})).toBeNull();
    });
});
