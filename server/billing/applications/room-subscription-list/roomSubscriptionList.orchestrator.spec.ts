import {describe, it, expect, vi} from 'vitest';
import {RoomSubscriptionListOrchestrator} from './roomSubscriptionList.orchestrator';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';

// phase 5b — ซ่อนรายการของห้องที่ถูกลบด้วย id ห้องที่ live จาก RoomPublicService แทน join room ใน repository
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
describe('RoomSubscriptionListOrchestrator', () => {
    it('Rule E: lists items of live rooms only', async () => {
        const repo = {list: vi.fn().mockResolvedValue({total: 0, data: []})};
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findLiveIdsByWorkSpaceId).mockResolvedValueOnce(['room-1', 'room-2']);
        const command = {skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}};

        await new RoomSubscriptionListOrchestrator(repo as never, {isLocked: vi.fn()} as never, roomRepo).execute(command as never);

        expect(roomRepo.findLiveIdsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(repo.list).toHaveBeenCalledWith(command, ['room-1', 'room-2']);
    });
});
