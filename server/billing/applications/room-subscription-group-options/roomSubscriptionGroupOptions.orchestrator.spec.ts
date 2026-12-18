import {describe, it, expect, vi} from 'vitest';
import {RoomSubscriptionGroupOptionsOrchestrator} from './roomSubscriptionGroupOptions.orchestrator';
import {IRoomSubscriptionRepository} from '@/server/billing/domain/repositories/roomSubscription.repository';
import {IRoomRepository} from '@/server/billing/domain/contracts/room.repository';
import {RoomSubscriptionEntity} from '@/server/billing/domain/entities/roomSubscription.entity';

const row = (id: string, roomId: string, name: string, amount: number) => RoomSubscriptionEntity.create({
    id, roomId, workSpaceId: 'ws-1', name, amount, isActive: true,
});

const setup = (rows: RoomSubscriptionEntity[], liveRoomIds = ['room-1', 'room-2']) => {
    const repo = {findCurrentActive: vi.fn().mockResolvedValue(rows)} as unknown as IRoomSubscriptionRepository;
    const roomRepo = {findLiveIdsByWorkSpaceId: vi.fn().mockResolvedValue(liveRoomIds)} as unknown as IRoomRepository;
    return {repo, roomRepo, orchestrator: new RoomSubscriptionGroupOptionsOrchestrator(repo, roomRepo)};
};

// Rule D — ตัวเลือกกลุ่มในบิลสะท้อนกลุ่มจริงในหน้า Settings (1 ชื่อ = 1 กลุ่ม, ราคาของแถวล่าสุด เหมือน members[0])
describe('RoomSubscriptionGroupOptionsOrchestrator', () => {
    it('lists each active group name once with its latest amount', async () => {
        // repository คืนเรียง createdAt desc — แถวแรกของแต่ละชื่อคือราคาล่าสุด
        const {orchestrator} = setup([
            row('s3', 'room-2', 'ค่าที่จอดรถ', 300),
            row('s2', 'room-1', 'ค่าเน็ตเสริม', 199),
            row('s1', 'room-1', 'ค่าที่จอดรถ', 250),
        ]);

        const result = await orchestrator.execute({workSpaceId: 'ws-1'});

        expect(result).toHaveLength(2);
        expect(result).toEqual(expect.arrayContaining([
            {name: 'ค่าที่จอดรถ', amount: 300},
            {name: 'ค่าเน็ตเสริม', amount: 199},
        ]));
    });

    it('reads only subscriptions of live rooms in the workspace', async () => {
        const {orchestrator, repo, roomRepo} = setup([], ['room-1']);

        await orchestrator.execute({workSpaceId: 'ws-1'});

        expect(roomRepo.findLiveIdsByWorkSpaceId).toHaveBeenCalledWith('ws-1');
        expect(repo.findCurrentActive).toHaveBeenCalledWith('ws-1', ['room-1']);
    });

    it('returns no options when the workspace has no subscriptions', async () => {
        const {orchestrator} = setup([]);
        expect(await orchestrator.execute({workSpaceId: 'ws-1'})).toEqual([]);
    });
});
