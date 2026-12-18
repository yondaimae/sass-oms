import {describe, it, expect, vi, beforeEach} from 'vitest';
import {makeBillingRoomRepo} from '@/server/billing/applications/testing/roomRepo.testing';
import {BillingRoomNotFoundError} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionGroupUpdateOrchestrator} from './roomSubscriptionGroupUpdate.orchestrator';
import {IRoomSubscriptionRepository} from '@/server/billing/domain/repositories/roomSubscription.repository';
import {
    RoomSubscriptionBillingCycleLockedError,
    RoomSubscriptionNameExistError,
} from '@/server/billing/domain/errors/billing.error';
import {RoomSubscriptionEntity} from '@/server/billing/domain/entities/roomSubscription.entity';
import {RoomSubscriptionGroupUpdateCommand} from '@/server/billing/applications/dto/roomSubscription.dto';
import {RoomSubscriptionEditableGuardService} from '@/server/billing/domain/services/roomSubscriptionEditableGuard.service';

const makeRepo = (): IRoomSubscriptionRepository => ({
    create: vi.fn(),
    createMany: vi.fn(),
    findById: vi.fn(),
    findByName: vi.fn(),
    findByNameAcrossRooms: vi.fn(),
    findExistingNamesAcrossRooms: vi.fn().mockResolvedValue([]),
    findCurrentActive: vi.fn(),
    softDeleteMany: vi.fn(),
    replaceMany: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    reviseCorrection: vi.fn(),
    createForInvoice: vi.fn(),
    deactivateSource: vi.fn(),
});

const WORKSPACE_ID = 'ws-1';
const NAME = 'ค่าอินเทอร์เน็ต';

const member = (roomId: string, id: string, overrides: Partial<{
    name: string; amount: number; isActive: boolean; createdAt: Date;
}> = {}) => RoomSubscriptionEntity.create({
    id, roomId, workSpaceId: WORKSPACE_ID, name: NAME, amount: 300, isActive: true,
    createdAt: new Date('2026-01-01'),
    ...overrides,
});

const COMMAND: RoomSubscriptionGroupUpdateCommand = {
    originalName: NAME,
    name: NAME,
    workSpaceId: WORKSPACE_ID,
    amount: 300,
    isActive: true,
    roomIds: ['room-1', 'room-2'],
};

describe('RoomSubscriptionGroupUpdateOrchestrator', () => {
    let repo: IRoomSubscriptionRepository;
    let guard: RoomSubscriptionEditableGuardService;
    let orchestrator: RoomSubscriptionGroupUpdateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        guard = {isLocked: vi.fn().mockResolvedValue(false)} as unknown as RoomSubscriptionEditableGuardService;
        orchestrator = new RoomSubscriptionGroupUpdateOrchestrator(repo, guard, makeBillingRoomRepo());
    });

    it('Rule 4: blocks the whole group edit and makes zero changes when any member is locked', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([
            member('room-1', 'sub-1', {createdAt: new Date('2026-01-01')}),
            member('room-2', 'sub-2', {createdAt: new Date('2026-02-01')}),
        ]);
        vi.mocked(guard.isLocked).mockResolvedValueOnce(false).mockResolvedValueOnce(true);

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(RoomSubscriptionBillingCycleLockedError);
        expect(repo.createMany).not.toHaveBeenCalled();
        expect(repo.softDeleteMany).not.toHaveBeenCalled();
        expect(repo.replaceMany).not.toHaveBeenCalled();
    });

    it('Rule 4b: only checks isLocked once for members created in the same month (memoized by ym)', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([
            member('room-1', 'sub-1', {createdAt: new Date('2026-01-05')}),
            member('room-2', 'sub-2', {createdAt: new Date('2026-01-20')}),
        ]);
        vi.mocked(guard.isLocked).mockResolvedValueOnce(false);

        await orchestrator.execute(COMMAND);

        expect(guard.isLocked).toHaveBeenCalledTimes(1);
    });

    it('Rule 5: creates a new row for a newly checked room with the group current values, via one batched createMany call', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([member('room-1', 'sub-1')]);
        vi.mocked(repo.createMany).mockResolvedValueOnce([member('room-2', 'sub-2')]);

        const command: RoomSubscriptionGroupUpdateCommand = {...COMMAND, roomIds: ['room-1', 'room-2']};
        await orchestrator.execute(command);

        expect(repo.createMany).toHaveBeenCalledTimes(1);
        const entities = vi.mocked(repo.createMany).mock.calls[0][0];
        expect(entities).toHaveLength(1);
        expect(entities[0].toJSON()).toMatchObject({roomId: 'room-2', name: NAME, amount: 300, isActive: true, referenceId: null});
    });

    it('Rule 6: soft-deletes the row of a room unchecked from the group, via one batched softDeleteMany call', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([
            member('room-1', 'sub-1'),
            member('room-2', 'sub-2'),
        ]);
        vi.mocked(repo.softDeleteMany).mockResolvedValueOnce(1);

        const command: RoomSubscriptionGroupUpdateCommand = {...COMMAND, roomIds: ['room-1']};
        await orchestrator.execute(command);

        expect(repo.softDeleteMany).toHaveBeenCalledWith(['sub-2'], WORKSPACE_ID);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('Rule 6b: throws when softDeleteMany reports fewer deletions than requested (race with a concurrent delete)', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([
            member('room-1', 'sub-1'),
            member('room-2', 'sub-2'),
        ]);
        vi.mocked(repo.softDeleteMany).mockResolvedValueOnce(0);

        const command: RoomSubscriptionGroupUpdateCommand = {...COMMAND, roomIds: ['room-1']};
        await expect(orchestrator.execute(command)).rejects.toThrow('Failed to delete room subscription');
    });

    it('Rule 7: chain-replaces a kept room whose shared values changed, via one batched replaceMany call', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([member('room-1', 'sub-1', {amount: 300})]);
        vi.mocked(repo.replaceMany).mockResolvedValueOnce([member('room-1', 'sub-1-new', {amount: 350, referenceId: 'sub-1'} as any)]);

        const command: RoomSubscriptionGroupUpdateCommand = {...COMMAND, roomIds: ['room-1'], amount: 350};
        await orchestrator.execute(command);

        expect(repo.replaceMany).toHaveBeenCalledTimes(1);
        expect(repo.replaceMany).toHaveBeenCalledWith(
            [{itemId: 'sub-1', roomId: 'room-1', name: NAME, amount: 350, isActive: true}],
            WORKSPACE_ID,
        );
    });

    it('Rule 7: leaves a kept room untouched when nothing actually changed', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([member('room-1', 'sub-1', {amount: 300})]);

        const command: RoomSubscriptionGroupUpdateCommand = {...COMMAND, roomIds: ['room-1'], amount: 300};
        await orchestrator.execute(command);

        expect(repo.replaceMany).not.toHaveBeenCalled();
        expect(repo.createMany).not.toHaveBeenCalled();
        expect(repo.softDeleteMany).not.toHaveBeenCalled();
    });

    it('Rule 7b: the final result keeps the original toKeep order even when only some members changed', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([
            member('room-1', 'sub-1', {amount: 300}),
            member('room-2', 'sub-2', {amount: 999}), // already at the target amount — stays unchanged
        ]);
        vi.mocked(repo.replaceMany).mockResolvedValueOnce([
            member('room-1', 'sub-1-new', {amount: 999, referenceId: 'sub-1'} as any),
        ]);

        const command: RoomSubscriptionGroupUpdateCommand = {...COMMAND, roomIds: ['room-1', 'room-2'], amount: 999};
        const result = await orchestrator.execute(command);

        expect(result.map((entity) => entity.id)).toEqual(['sub-1-new', 'sub-2']);
    });

    it('Rule 8: rejects the whole rename when it collides with a different existing item on a target room', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([member('room-1', 'sub-1')]);
        vi.mocked(repo.findExistingNamesAcrossRooms).mockResolvedValueOnce(['room-1']);

        const command: RoomSubscriptionGroupUpdateCommand = {
            ...COMMAND, name: 'ค่าไฟส่วนกลาง', roomIds: ['room-1'],
        };

        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(RoomSubscriptionNameExistError);
        expect(repo.replaceMany).not.toHaveBeenCalled();
        expect(repo.createMany).not.toHaveBeenCalled();
        expect(repo.softDeleteMany).not.toHaveBeenCalled();
    });

    it('removes every member when roomIds is submitted empty (edit-to-delete-the-whole-group)', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([
            member('room-1', 'sub-1'),
            member('room-2', 'sub-2'),
        ]);
        vi.mocked(repo.softDeleteMany).mockResolvedValueOnce(2);

        const command: RoomSubscriptionGroupUpdateCommand = {...COMMAND, roomIds: []};
        await orchestrator.execute(command);

        expect(repo.softDeleteMany).toHaveBeenCalledWith(['sub-1', 'sub-2'], WORKSPACE_ID);
        expect(repo.softDeleteMany).toHaveBeenCalledTimes(1);
        expect(repo.createMany).not.toHaveBeenCalled();
    });

    it('does not run the rename-collision check when the name is unchanged', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([member('room-1', 'sub-1')]);

        const command: RoomSubscriptionGroupUpdateCommand = {...COMMAND, roomIds: ['room-1']};
        await orchestrator.execute(command);

        expect(repo.findExistingNamesAcrossRooms).not.toHaveBeenCalled();
    });

    // phase 5b — เช็คเฉพาะห้องที่เพิ่งติ๊กเข้ามาใหม่ (เหมือนที่ createMany เคยเช็ค) ก่อนเขียนอะไรทั้งนั้น
    it('Rule D: rejects a newly checked room that is not a live room of the workspace, before any write', async () => {
        vi.mocked(repo.findByNameAcrossRooms).mockResolvedValueOnce([member('room-1', 'sub-1')]);
        const roomRepo = makeBillingRoomRepo();
        vi.mocked(roomRepo.findExistByIds).mockResolvedValueOnce([]);
        const guarded = new RoomSubscriptionGroupUpdateOrchestrator(repo, guard, roomRepo);

        await expect(guarded.execute({...COMMAND, roomIds: ['room-1', 'room-gone']})).rejects.toBeInstanceOf(BillingRoomNotFoundError);
        expect(roomRepo.findExistByIds).toHaveBeenCalledWith(['room-gone'], WORKSPACE_ID);
        expect(repo.createMany).not.toHaveBeenCalled();
        expect(repo.softDeleteMany).not.toHaveBeenCalled();
        expect(repo.replaceMany).not.toHaveBeenCalled();
    });
});
