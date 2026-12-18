import {describe, it, expect, vi} from 'vitest';
import {StorageObjectPruneOrchestrator} from './storageObjectPrune.orchestrator';

// A6 Rule J — บันทึกเก่าเกิน 7 วันลบได้ ยกเว้นไฟล์ค้างของ bucket ที่ยังรอเก็บกวาด (docs/fix/security/slip-upload-abuse.md)
describe('StorageObjectPruneOrchestrator', () => {
    it('Rule J: deletes records older than 7 days but keeps unclaimed plan slips for the cleanup job', async () => {
        const repo = {deleteBefore: vi.fn().mockResolvedValue(4)};

        const result = await new StorageObjectPruneOrchestrator(repo as never).execute({now: new Date('2026-10-24T00:00:00Z')});

        expect(repo.deleteBefore).toHaveBeenCalledWith(new Date('2026-10-17T00:00:00Z'), ['platFormSlip']);
        expect(result).toEqual({deleted: 4});
    });
});
