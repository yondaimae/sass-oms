import {describe, it, expect, vi} from 'vitest';
import {StorageUnclaimedListOrchestrator} from './storageUnclaimedList.orchestrator';

// A6 Rule I — รายการไฟล์ค้างให้ domain เจ้าของตรวจก่อนเก็บกวาด (docs/fix/security/slip-upload-abuse.md)
describe('StorageUnclaimedListOrchestrator', () => {
    it('lists unclaimed files of the bucket uploaded before the cut-off', async () => {
        const before = new Date('2026-10-23T00:00:00Z');
        const repo = {listUnclaimedBefore: vi.fn().mockResolvedValue(['a', 'b'])};

        expect(await new StorageUnclaimedListOrchestrator(repo as never).execute({bucket: 'b', before, limit: 50})).toEqual(['a', 'b']);
        expect(repo.listUnclaimedBefore).toHaveBeenCalledWith('b', before, 50);
    });
});
