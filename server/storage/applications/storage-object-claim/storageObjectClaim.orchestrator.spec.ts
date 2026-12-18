import {describe, it, expect, vi} from 'vitest';
import {StorageObjectClaimOrchestrator} from './storageObjectClaim.orchestrator';

// A6 Rule H — ไฟล์ที่ domain ผู้ใช้ยืนยันว่าใช้แล้ว ไม่ถูกเก็บกวาด (docs/fix/security/slip-upload-abuse.md)
describe('StorageObjectClaimOrchestrator', () => {
    it('claims the file at the given time and reports whether it was recorded', async () => {
        const now = new Date('2026-10-24T00:00:00Z');
        const repo = {claim: vi.fn().mockResolvedValue(true)};

        expect(await new StorageObjectClaimOrchestrator(repo as never).execute({path: 'p', bucket: 'b', now})).toBe(true);
        expect(repo.claim).toHaveBeenCalledWith('p', 'b', now);
    });
});
