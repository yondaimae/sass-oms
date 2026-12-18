import {describe, it, expect, vi} from 'vitest';
import {MeterRecordListOrchestrator} from './meterRecordList.orchestrator';

// phase 4 — ซ่อนมิเตอร์ของห้องที่ถูกลบด้วย id ห้องที่ live จาก RoomPublicService แทน join room
// ดู docs/fix/architecture/phase4-meter-boundary.md
describe('MeterRecordListOrchestrator', () => {
    it('Rule B: lists readings of live rooms only', async () => {
        const repo = {list: vi.fn().mockResolvedValue({total: 0, data: []})};
        const roomRepo = {findExistByIds: vi.fn(), findLiveIdsByWorkSpaceId: vi.fn().mockResolvedValue(['room-1', 'room-2'])};
        const command = {skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}};

        const result = await new MeterRecordListOrchestrator(repo as never, roomRepo).execute(command as never);

        expect(roomRepo.findLiveIdsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(repo.list).toHaveBeenCalledWith(command, ['room-1', 'room-2']);
        expect(result).toEqual({total: 0, data: []});
    });
});
