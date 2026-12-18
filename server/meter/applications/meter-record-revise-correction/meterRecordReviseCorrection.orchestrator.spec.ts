import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MeterRecordReviseCorrectionOrchestrator} from './meterRecordReviseCorrection.orchestrator';
import {IMeterRecordRepository} from '@/server/meter/domain/repositories/meterRecord.repository';
import {IRoomRepository} from '@/server/meter/domain/contracts/rooms.repository';
import {
    MeterLaterMonthBilledError,
    MeterPrevReadingLockedError,
    MeterRecordNotFoundError,
} from '@/server/meter/domain/errors/meter.error';
import {MeterEditableGuardService} from '@/server/meter/domain/services/meterEditableGuard.service';
import {MeterRecordEntity} from '@/server/meter/domain/entities/meterRecord.entity';

const makeGuard = (locked: string[] = []) => ({
    assertEditable: vi.fn(),
    findLockedRoomIds: vi.fn().mockResolvedValue(locked),
}) as unknown as MeterEditableGuardService;

const existing = {
    id: 'reading-1', roomId: 'room-1', type: 'WATER' as const, unitPrice: 18, cycleMonth: 6, cycleYear: 2026, workSpaceId: 'ws-1',
    prevReading: 10, currReading: 20, totalAmount: 180,
};

const makeRepo = (): IMeterRecordRepository => ({
    create: vi.fn(),
    list: vi.fn(),
    findExistByCycle: vi.fn(),
    findActiveByCycle: vi.fn(),
    deactivateByIds: vi.fn(),
    findLatestActiveCycle: vi.fn(),
    findActiveByCycleAndType: vi.fn(),
    findByCycle: vi.fn(),
    findLiveById: vi.fn().mockResolvedValue(existing),
    reviseCorrection: vi.fn().mockResolvedValue({sourceId: 'reading-2', amount: 270}),
    createForInvoice: vi.fn(),
    findChainNeighbours: vi.fn().mockResolvedValue(new Map()),
    createManyMeterRecord: vi.fn().mockImplementation((entities: MeterRecordEntity[]) =>
        Promise.resolve(entities.map((e, i) => MeterRecordEntity.create({...e.toJSON(), id: `cascade-id-${i}`})))),
});

const makeRoomRepo = (liveIds: string[] = ['room-1']): IRoomRepository => ({
    findExistByIds: vi.fn().mockResolvedValue(liveIds),
    findLiveIdsByWorkSpaceId: vi.fn(),
});

const command = {
    previousSourceId: 'reading-1',
    newPrevReading: 10,
    newCurrReading: 25,
    actorId: 'actor-1',
    workSpaceId: 'ws-1',
};

// phase 4 — กติกา "ห้ามแก้มิเตอร์ของห้องที่ถูกลบ/ของ workspace อื่น" ย้ายจาก join room ใน repository ขึ้นมาที่ orchestrator
// ดู docs/fix/architecture/phase4-meter-boundary.md
describe('MeterRecordReviseCorrectionOrchestrator', () => {
    let repo: IMeterRecordRepository;
    let roomRepo: IRoomRepository;

    beforeEach(() => {
        repo = makeRepo();
        roomRepo = makeRoomRepo();
    });

    it('Rule C: revises a reading of a live room', async () => {
        const result = await new MeterRecordReviseCorrectionOrchestrator(repo, roomRepo, makeGuard()).execute(command);

        expect(repo.findLiveById).toHaveBeenCalledWith('reading-1', 'ws-1');
        expect(roomRepo.findExistByIds).toHaveBeenCalledWith(['room-1'], 'ws-1');
        expect(repo.reviseCorrection).toHaveBeenCalledWith(existing, {
            newPrevReading: 10, newCurrReading: 25, actorId: 'actor-1', workSpaceId: 'ws-1',
        });
        expect(result).toMatchObject({sourceId: 'reading-2', amount: 270});
    });

    it('Rule C: rejects revising a reading whose room was deleted', async () => {
        roomRepo = makeRoomRepo([]);
        await expect(new MeterRecordReviseCorrectionOrchestrator(repo, roomRepo, makeGuard()).execute(command))
            .rejects.toBeInstanceOf(MeterRecordNotFoundError);
        expect(repo.reviseCorrection).not.toHaveBeenCalled();
    });

    it('Rule C: rejects revising a reading of another workspace', async () => {
        vi.mocked(repo.findLiveById).mockResolvedValueOnce(null);
        await expect(new MeterRecordReviseCorrectionOrchestrator(repo, roomRepo, makeGuard()).execute(command))
            .rejects.toBeInstanceOf(MeterRecordNotFoundError);
        expect(roomRepo.findExistByIds).not.toHaveBeenCalled();
        expect(repo.reviseCorrection).not.toHaveBeenCalled();
    });

    // ห่วงโซ่เลขมิเตอร์ผ่าน Edit Invoice — docs/fix/meter/meter-reading-correction.md Rule D/E
    describe('meter reading chain', () => {
        const chainReading = (overrides: Record<string, unknown> = {}) => ({
            id: 'reading-next', roomId: 'room-1', workSpaceId: 'ws-1', type: 'WATER' as const,
            prevReading: 20, currReading: 40, unitPrice: 18, totalAmount: 360, cycleMonth: 7, cycleYear: 2026,
            ...overrides,
        });
        const withNeighbours = (value: { previous?: unknown; next?: unknown }) =>
            vi.mocked(repo.findChainNeighbours).mockResolvedValueOnce(
                new Map([['room-1-WATER', {previous: value.previous ?? null, next: value.next ?? null}]]) as never,
            );

        it('Rule D: rejects a prevReading change on a reading that is not the first of its room and type', async () => {
            withNeighbours({previous: chainReading({id: 'reading-0', cycleMonth: 5, currReading: 10})});
            await expect(new MeterRecordReviseCorrectionOrchestrator(repo, roomRepo, makeGuard())
                .execute({...command, newPrevReading: 5, newCurrReading: 20}))
                .rejects.toBeInstanceOf(MeterPrevReadingLockedError);
            expect(repo.reviseCorrection).not.toHaveBeenCalled();
        });

        it('Rule D: allows a prevReading change on the first reading of a room and type', async () => {
            await new MeterRecordReviseCorrectionOrchestrator(repo, roomRepo, makeGuard())
                .execute({...command, newPrevReading: 0, newCurrReading: 20});
            expect(repo.findChainNeighbours).toHaveBeenCalledWith('ws-1', ['room-1'], 6, 2026);
            expect(repo.reviseCorrection).toHaveBeenCalled();
        });

        it('Rule D: allows setting a non-first prevReading back to the earlier reading current value', async () => {
            withNeighbours({previous: chainReading({id: 'reading-0', cycleMonth: 5, currReading: 12})});
            await new MeterRecordReviseCorrectionOrchestrator(repo, roomRepo, makeGuard())
                .execute({...command, newPrevReading: 12, newCurrReading: 20});
            expect(repo.reviseCorrection).toHaveBeenCalled();
        });

        it('Rule D: cascades a current reading change to the next unbilled reading', async () => {
            withNeighbours({next: chainReading()});
            const guard = makeGuard([]);
            const result = await new MeterRecordReviseCorrectionOrchestrator(repo, roomRepo, guard)
                .execute({...command, newPrevReading: 10, newCurrReading: 25});

            expect(vi.mocked(guard.findLockedRoomIds)).toHaveBeenCalledWith('ws-1', 7, 2026);
            const [cascaded] = vi.mocked(repo.createManyMeterRecord).mock.calls[0][0] as MeterRecordEntity[];
            expect(cascaded.toJSON()).toMatchObject({prevReading: 25, currReading: 40, totalAmount: 270, referenceId: 'reading-next', actorId: 'actor-1'});
            expect(repo.deactivateByIds).toHaveBeenCalledWith(['reading-next']);
            expect(result.corrections).toEqual([
                expect.objectContaining({
                    meterReadingId: 'reading-2', replacedId: 'reading-1', cascade: false,
                    before: {prevReading: 10, currReading: 20, totalAmount: 180},
                    after: {prevReading: 10, currReading: 25, totalAmount: 270},
                }),
                expect.objectContaining({
                    replacedId: 'reading-next', cascade: true, cycleMonth: 7,
                    before: {prevReading: 20, currReading: 40, totalAmount: 360},
                    after: {prevReading: 25, currReading: 40, totalAmount: 270},
                }),
            ]);
        });

        it('Rule D: rejects a current reading change when the next reading month has a live invoice', async () => {
            withNeighbours({next: chainReading()});
            await expect(new MeterRecordReviseCorrectionOrchestrator(repo, roomRepo, makeGuard(['room-1']))
                .execute({...command, newPrevReading: 10, newCurrReading: 25}))
                .rejects.toBeInstanceOf(MeterLaterMonthBilledError);
            expect(repo.reviseCorrection).not.toHaveBeenCalled();
            expect(repo.createManyMeterRecord).not.toHaveBeenCalled();
        });
    });
});
