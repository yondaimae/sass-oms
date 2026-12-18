import {describe, it, expect, vi} from 'vitest';
import {StorageUnclaimedPurgeOrchestrator} from './storageUnclaimedPurge.orchestrator';

// A6 Rule I — ลบไฟล์ค้าง: ลบได้เฉพาะไฟล์ที่ยังไม่ถูก claim ณ ตอนลบ (docs/fix/security/slip-upload-abuse.md)
describe('StorageUnclaimedPurgeOrchestrator', () => {
    const make = (removed: string[]) => {
        const objects = {deleteUnclaimed: vi.fn().mockResolvedValue(removed)};
        const storage = {deleteMany: vi.fn().mockResolvedValue(undefined)};
        return {objects, storage, orchestrator: new StorageUnclaimedPurgeOrchestrator(objects as never, storage as never)};
    };

    it('Rule I: deletes only the files whose unclaimed record it removed — a file claimed in the meantime stays', async () => {
        const {objects, storage, orchestrator} = make(['plan-purchases/ws-1/a.png']);

        const result = await orchestrator.execute({bucket: 'platFormSlip', paths: ['plan-purchases/ws-1/a.png', 'plan-purchases/ws-1/b.png']});

        expect(objects.deleteUnclaimed).toHaveBeenCalledWith('platFormSlip', ['plan-purchases/ws-1/a.png', 'plan-purchases/ws-1/b.png']);
        expect(storage.deleteMany).toHaveBeenCalledWith(['plan-purchases/ws-1/a.png'], 'platFormSlip');
        expect(result).toEqual({deleted: 1});
    });

    it('touches no file when nothing was unclaimed', async () => {
        const {storage, orchestrator} = make([]);
        expect(await orchestrator.execute({bucket: 'platFormSlip', paths: ['x']})).toEqual({deleted: 0});
        expect(storage.deleteMany).not.toHaveBeenCalled();
    });

    it('does nothing for an empty list', async () => {
        const {objects, orchestrator} = make([]);
        await orchestrator.execute({bucket: 'platFormSlip', paths: []});
        expect(objects.deleteUnclaimed).not.toHaveBeenCalled();
    });
});
