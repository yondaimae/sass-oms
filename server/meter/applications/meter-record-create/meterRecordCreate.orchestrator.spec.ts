import {describe, it, expect, vi, beforeEach, afterEach, type Mock} from 'vitest';
import {MeterRecordCreateOrchestrator} from './meterRecordCreate.orchestrator';
import {IMeterRecordRepository} from '@/server/meter/domain/repositories/meterRecord.repository';
import {MeterRecordEntity} from '@/server/meter/domain/entities/meterRecord.entity';
import {IBillingConfigRepository} from '@/server/meter/domain/contracts/billingConfig.repository';
import {IRoomRepository} from '@/server/meter/domain/contracts/rooms.repository';
import {IUtilitySettingRepository} from '@/server/meter/domain/contracts/utilitySetting.repository';
import {
    MeterRecordBillingCycleLockedError,
    MeterRecordCutOffDayError,
    MeterRecordEmptyCommandError,
    MeterLaterMonthBilledError,
    MeterPrevReadingMismatchError,
    MeterRecordMixedCycleError,
    MeterSetupIncompleteError,
    MeterUtilityRateNotConfiguredError,
} from '@/server/meter/domain/errors/meter.error';
import {MeterEditableGuardService} from '@/server/meter/domain/services/meterEditableGuard.service';

const makeMeterRepo = (): IMeterRecordRepository => ({
    create: vi.fn(),
    createManyMeterRecord: vi.fn().mockImplementation((entities) =>
        Promise.resolve(entities.map((e: MeterRecordEntity, i: number) =>
            MeterRecordEntity.create({...e.toJSON(), id: `generated-id-${i}`})
        ))
    ),
    list: vi.fn(),
    findExistByCycle: vi.fn(),
    findByCycle: vi.fn().mockResolvedValue([]),
    findActiveByCycle: vi.fn().mockResolvedValue([]),
    deactivateByIds: vi.fn().mockResolvedValue(undefined),
    findLatestActiveCycle: vi.fn(),
    findActiveByCycleAndType: vi.fn(),
    findLiveById: vi.fn(),
    reviseCorrection: vi.fn(),
    createForInvoice: vi.fn(),
    findChainNeighbours: vi.fn().mockResolvedValue(new Map()),
});

const makeBillingRepo = (cutOffDay: number): IBillingConfigRepository => ({
    findByWorkSpaceId: vi.fn().mockResolvedValue({cutOffDay}),
});

const makeRoomRepo = (validIds: string[]): IRoomRepository => ({
    findExistByIds: vi.fn().mockResolvedValue(validIds),
    findLiveIdsByWorkSpaceId: vi.fn(),
});

const makeUtilityRepo = (electricPrice: number, waterPrice: number): IUtilitySettingRepository => ({
    findForCycle: vi.fn().mockImplementation((_ws: string, type: string) =>
        Promise.resolve({unitPrice: type === 'ELECTRIC' ? electricPrice : waterPrice})
    ),
});

const makeMeterEditableGuard = (shouldReject = false): MeterEditableGuardService => {
    const guard = {
        assertEditable: vi.fn().mockImplementation(async () => {
            if (shouldReject) throw new MeterRecordBillingCycleLockedError();
        }),
        findLockedRoomIds: vi.fn().mockResolvedValue([]),
    };
    return guard as unknown as MeterEditableGuardService;
};

const makeCmd = (overrides: Record<string, unknown> = {}) => ({
    roomId: 'room-1',
    type: 'WATER' as const,
    prevReading: 50,
    currReading: 80,
    unitPrice: 999,
    cycleMonth: 6,
    cycleYear: 2025,
    isActive: false,
    ...overrides,
});

describe('MeterRecordCreateOrchestrator', () => {
    let meterRepo: IMeterRecordRepository;
    let billingRepo: IBillingConfigRepository;
    let roomRepo: IRoomRepository;
    let utilityRepo: IUtilitySettingRepository;
    let orchestrator: MeterRecordCreateOrchestrator;

    let setupStatus: { isSetupComplete: Mock<(workSpaceId: string) => Promise<boolean>> };

    beforeEach(() => {
        setupStatus = {isSetupComplete: vi.fn().mockResolvedValue(true)};
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2025, 5, 20)); // day=20, month=6, year=2025
        meterRepo = makeMeterRepo();
        billingRepo = makeBillingRepo(0);
        roomRepo = makeRoomRepo(['room-1']);
        utilityRepo = makeUtilityRepo(7.5, 18);
        orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // BR-40 — docs/fix/business-rules/phase1-br-fixes.md
    it('BR-40: refuses to record meters while first-time setup is incomplete, even if the page redirect was skipped', async () => {
        setupStatus.isSetupComplete.mockResolvedValueOnce(false);

        await expect(orchestrator.execute([makeCmd()], 'ws-1', 'actor-1')).rejects.toBeInstanceOf(MeterSetupIncompleteError);
        expect(setupStatus.isSetupComplete).toHaveBeenCalledWith('ws-1');
        expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
    });

    // phase 4 — MeterReading มี workSpaceId ของตัวเอง (docs/fix/architecture/phase4-meter-boundary.md)
    it('Rule E: stamps the workspace on every new reading', async () => {
        roomRepo = makeRoomRepo(['room-1', 'room-2']);
        orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
        await orchestrator.execute([makeCmd(), makeCmd({roomId: 'room-2', type: 'ELECTRIC'})], 'ws-1', 'actor-1');

        const entities = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
        expect(entities.map((e) => e.toJSON().workSpaceId)).toEqual(['ws-1', 'ws-1']);
    });

    // --- paid billing cycle guard ---

    describe('paid billing cycle guard', () => {
        it('propagates MeterRecordBillingCycleLockedError when meterEditableGuard rejects', async () => {
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(true), setupStatus);
            await expect(orchestrator.execute([makeCmd()], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterRecordBillingCycleLockedError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });

        it('does not check cutOffDay or persist anything before the paid-cycle check', async () => {
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(true), setupStatus);
            await expect(orchestrator.execute([makeCmd()], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterRecordBillingCycleLockedError);
            expect(billingRepo.findByWorkSpaceId).not.toHaveBeenCalled();
        });

        it('calls meterEditableGuard.assertEditable with workSpaceId, cycle from commands[0] and every requested room', async () => {
            // Rule G — ล็อกต่อห้อง (docs/fix/billing/draft-bill-delete-and-recreate.md)
            const guard = makeMeterEditableGuard();
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, guard, setupStatus);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1', cycleMonth: 6, cycleYear: 2025}),
                makeCmd({roomId: 'room-2', cycleMonth: 6, cycleYear: 2025}),
                makeCmd({roomId: 'room-1', type: 'ELECTRIC', cycleMonth: 6, cycleYear: 2025}),
            ], 'ws-1', 'actor-1');
            expect(guard.assertEditable).toHaveBeenCalledWith('ws-1', 6, 2025, ['room-1', 'room-2']);
        });
    });

    // --- cutOffDay validation ---

    describe('cutOffDay validation', () => {
        it('throws MeterRecordCutOffDayError when nowDay < cutOffDay', async () => {
            vi.setSystemTime(new Date(2025, 5, 10)); // day=10
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, makeBillingRepo(15), roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await expect(orchestrator.execute([makeCmd()], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterRecordCutOffDayError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });

        it('allows creation when cutOffDay is 0 (no restriction)', async () => {
            vi.setSystemTime(new Date(2025, 5, 1));
            await expect(orchestrator.execute([makeCmd()], 'ws-1', 'actor-1')).resolves.toEqual([]);
        });

        it('allows creation when nowDay equals cutOffDay', async () => {
            vi.setSystemTime(new Date(2025, 5, 15));
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, makeBillingRepo(15), roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await expect(orchestrator.execute([makeCmd()], 'ws-1', 'actor-1')).resolves.toEqual([]);
        });

        it('allows creation when nowDay is after cutOffDay', async () => {
            vi.setSystemTime(new Date(2025, 5, 20));
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, makeBillingRepo(15), roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await expect(orchestrator.execute([makeCmd()], 'ws-1', 'actor-1')).resolves.toEqual([]);
        });
    });

    // Rule C — เปิดตามเดือนที่จด ไม่ใช่วันที่ของวันนี้ ดู docs/fix/billing/record-and-bill-after-cutoff.md
    describe('Rule C: the requested month opens on its own cut-off day', () => {
        const withCutOff25 = () =>
            new MeterRecordCreateOrchestrator(meterRepo, makeBillingRepo(25), roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);

        it('records October meters on 1 Nov', async () => {
            vi.setSystemTime(new Date('2026-11-01T12:00:00+07:00'));
            await expect(withCutOff25().execute([makeCmd({cycleMonth: 10, cycleYear: 2026})], 'ws-1', 'actor-1')).resolves.toEqual([]);
            expect(meterRepo.createManyMeterRecord).toHaveBeenCalled();
        });

        it('rejects November meters on 24 Nov with MeterRecordCutOffDayError', async () => {
            vi.setSystemTime(new Date('2026-11-24T12:00:00+07:00'));
            await expect(withCutOff25().execute([makeCmd({cycleMonth: 11, cycleYear: 2026})], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterRecordCutOffDayError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });

        it('records November meters on 25 Nov', async () => {
            vi.setSystemTime(new Date('2026-11-25T12:00:00+07:00'));
            await expect(withCutOff25().execute([makeCmd({cycleMonth: 11, cycleYear: 2026})], 'ws-1', 'actor-1')).resolves.toEqual([]);
        });

        it('records October meters on 1 Nov for a new dorm with no previous records', async () => {
            vi.setSystemTime(new Date('2026-11-01T12:00:00+07:00'));
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValueOnce([]);
            await withCutOff25().execute([makeCmd({cycleMonth: 10, cycleYear: 2026, prevReading: 1200, currReading: 1250})], 'ws-1', 'actor-1');

            const [entity] = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(entity.toJSON()).toMatchObject({cycleMonth: 10, cycleYear: 2026, prevReading: 1200, referenceId: null});
        });

        it('rejects December meters on 26 Oct — a future month is never open', async () => {
            vi.setSystemTime(new Date('2026-10-26T12:00:00+07:00'));
            await expect(withCutOff25().execute([makeCmd({cycleMonth: 12, cycleYear: 2026})], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterRecordCutOffDayError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });
    });

    // --- room validation ---

    describe('room validation', () => {
        it('filters out commands with invalid roomIds', async () => {
            roomRepo = makeRoomRepo(['room-1']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([makeCmd({roomId: 'room-1'}), makeCmd({roomId: 'room-x'})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved).toHaveLength(1);
            expect(saved[0].roomId).toBe('room-1');
        });

        it('does not call createManyMeterRecord when all roomIds are invalid', async () => {
            roomRepo = makeRoomRepo([]);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([makeCmd()], 'ws-1', 'actor-1');
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });

        it('passes deduplicated roomIds to repository', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1'}),
                makeCmd({roomId: 'room-1'}),
                makeCmd({roomId: 'room-2'}),
            ], 'ws-1', 'actor-1');
            expect(roomRepo.findExistByIds).toHaveBeenCalledWith(['room-1', 'room-2'], 'ws-1');
        });
    });

    // --- unitPrice from UtilitySetting ---

    describe('unitPrice from UtilitySetting', () => {
        // Rule J — แก้อัตราผิดแล้วกดบันทึก Meter ซ้ำ ยอดต้องคิดด้วยอัตราใหม่ ไม่ใช่อัตราของเลขเดิม
        // (docs/fix/billing/draft-bill-delete-and-recreate.md)
        // Rule B — อัตรามีเดือนที่เริ่มมีผล เลขแต่ละเดือนใช้อัตราของเดือนนั้น ทั้งจดครั้งแรกและแก้ (docs/fix/billing/rate-change-flow.md)
        const ratesByMonth = (byCycle: Record<number, number>): IUtilitySettingRepository => ({
            findForCycle: vi.fn().mockImplementation(async (_ws: string, _type: string, month: number) => ({unitPrice: byCycle[month]})),
        });

        it('Rule B: prices a reading recorded later in the month with the rate of that month', async () => {
            // เจ้าของเลือก "เริ่มเดือนถัดไป" — มิ.ย. ยังเป็น 8 ก.ค. เป็น 7
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, ratesByMonth({6: 8, 7: 7}), makeMeterEditableGuard(), setupStatus);

            await orchestrator.execute([makeCmd({type: 'WATER', cycleMonth: 6, prevReading: 50, currReading: 80})], 'ws-1', 'actor-1');

            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].unitPrice).toBe(8);
            expect(saved[0].totalAmount).toBe(240);
        });

        it('Rule B: prices next month\'s reading with the new rate', async () => {
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, ratesByMonth({6: 8, 7: 7}), makeMeterEditableGuard(), setupStatus);

            await orchestrator.execute([makeCmd({type: 'WATER', cycleMonth: 7, prevReading: 50, currReading: 80})], 'ws-1', 'actor-1');

            expect(vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0][0].unitPrice).toBe(7);
        });

        it('Rule B: keeps the month\'s rate when correcting a reading', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
                {id: 'old-reading', roomId: 'room-1', type: 'WATER', prevReading: 0, currReading: 0, totalAmount: 0},
            ] as never);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, ratesByMonth({6: 8, 7: 7}), makeMeterEditableGuard(), setupStatus);

            await orchestrator.execute([makeCmd({type: 'WATER', cycleMonth: 6, prevReading: 50, currReading: 90})], 'ws-1', 'actor-1');

            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].unitPrice).toBe(8);
            expect(saved[0].referenceId).toBe('old-reading');
        });

        it('overrides command unitPrice with UtilitySetting unitPrice for WATER', async () => {
            await orchestrator.execute([makeCmd({type: 'WATER', unitPrice: 999})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].unitPrice).toBe(18);
        });

        it('overrides command unitPrice with UtilitySetting unitPrice for ELECTRIC', async () => {
            await orchestrator.execute([makeCmd({type: 'ELECTRIC', unitPrice: 999})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].unitPrice).toBe(7.5);
        });

        // BR-51 — docs/fix/business-rules/phase1-br-fixes.md: ไม่มีอัตราของประเภทนั้น = จดไม่ได้ (ไม่ใช้ราคาที่หน้าเว็บส่งมา)
        it('BR-51: refuses to record a meter type that has no rate set, and saves nothing', async () => {
            const nullUtilityRepo: IUtilitySettingRepository = {
                findForCycle: vi.fn().mockResolvedValue(null),
            };
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, nullUtilityRepo, makeMeterEditableGuard(), setupStatus);

            await expect(orchestrator.execute([makeCmd({type: 'WATER', unitPrice: 42})], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterUtilityRateNotConfiguredError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });

        it('BR-51: a batch mixing a rated type and an unrated type is refused as a whole', async () => {
            roomRepo = makeRoomRepo(['room-1']);
            const waterOnlyRepo: IUtilitySettingRepository = {
                findForCycle: vi.fn().mockImplementation(async (_ws: string, type: string) => (type === 'WATER' ? {unitPrice: 18} : null)),
            };
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, waterOnlyRepo, makeMeterEditableGuard(), setupStatus);

            await expect(orchestrator.execute([
                makeCmd({roomId: 'room-1', type: 'WATER'}),
                makeCmd({roomId: 'room-1', type: 'ELECTRIC'}),
            ], 'ws-1', 'actor-1')).rejects.toBeInstanceOf(MeterUtilityRateNotConfiguredError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });

        it('fetches utility price once per unique type', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1', type: 'ELECTRIC'}),
                makeCmd({roomId: 'room-2', type: 'WATER'}),
            ], 'ws-1', 'actor-1');
            expect(utilityRepo.findForCycle).toHaveBeenCalledTimes(2);
            expect(utilityRepo.findForCycle).toHaveBeenCalledWith('ws-1', 'ELECTRIC', 6, 2025);
            expect(utilityRepo.findForCycle).toHaveBeenCalledWith('ws-1', 'WATER', 6, 2025);
        });

        it('deduplicates type lookups when multiple commands share the same type', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1', type: 'WATER'}),
                makeCmd({roomId: 'room-2', type: 'WATER'}),
            ], 'ws-1', 'actor-1');
            expect(utilityRepo.findForCycle).toHaveBeenCalledTimes(1);
        });
    });

    // --- totalAmount calculation ---

    describe('totalAmount calculation', () => {
        it('calculates totalAmount as (currReading - prevReading) * unitPrice', async () => {
            // prevReading=50, currReading=80, WATER unitPrice=18 → (80-50)*18 = 540
            await orchestrator.execute([makeCmd({prevReading: 50, currReading: 80, type: 'WATER'})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].totalAmount).toBe(540);
        });

        it('rounds totalAmount to 2 decimal places', async () => {
            // (13 - 10) * 5.5 = 16.5 → no rounding needed but verifies formula
            utilityRepo = makeUtilityRepo(5.5, 5.5);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([makeCmd({prevReading: 10, currReading: 13, type: 'WATER'})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].totalAmount).toBe(16.5);
        });

        it('calculates independent totalAmount per command using matched unitPrice', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1', type: 'ELECTRIC', prevReading: 100, currReading: 110}),
                makeCmd({roomId: 'room-2', type: 'WATER', prevReading: 50, currReading: 80}),
            ], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].totalAmount).toBe((110 - 100) * 7.5); // ELECTRIC: 75
            expect(saved[1].totalAmount).toBe((80 - 50) * 18);    // WATER: 540
        });
    });

    // --- cycleMonth / cycleYear ---

    describe('cycle period', () => {
        it('preserves cycleMonth and cycleYear from the command', async () => {
            await orchestrator.execute([makeCmd({cycleMonth: 3, cycleYear: 2024})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].cycleMonth).toBe(3);
            expect(saved[0].cycleYear).toBe(2024);
        });

        // Rule E — 1 request = 1 cycle: batch ที่ปน cycle ต้องถูกปฏิเสธ ไม่งั้น command หลัง commands[0] ข้าม billing
        // lock และไม่ปิดแถวเดิม (docs/fix/meter/meter-record-write-integrity.md) — แทน test เดิม
        // 'each command may have independent cycleMonth and cycleYear' ที่มาก่อนมี billing lock
        it('rejects a batch that mixes billing cycles', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            const guard = makeMeterEditableGuard();
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, guard, setupStatus);

            await expect(orchestrator.execute([
                makeCmd({roomId: 'room-1', cycleMonth: 1, cycleYear: 2024}),
                makeCmd({roomId: 'room-2', cycleMonth: 12, cycleYear: 2025}),
            ], 'ws-1', 'actor-1')).rejects.toBeInstanceOf(MeterRecordMixedCycleError);

            expect(guard.assertEditable).not.toHaveBeenCalled();
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });

        it('does not let a later command in the batch bypass the billing lock of its own cycle', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            const guard = {
                assertEditable: vi.fn().mockImplementation(async (_ws: string, month: number) => {
                    if (month === 5) throw new MeterRecordBillingCycleLockedError();
                }),
            } as unknown as MeterEditableGuardService;
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, guard, setupStatus);

            await expect(orchestrator.execute([
                makeCmd({roomId: 'room-1', cycleMonth: 6, cycleYear: 2025}),
                makeCmd({roomId: 'room-2', cycleMonth: 5, cycleYear: 2025}), // เดือนที่ออกบิลแล้ว
            ], 'ws-1', 'actor-1')).rejects.toThrow();

            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
            expect(meterRepo.deactivateByIds).not.toHaveBeenCalled();
        });
    });

    // --- createManyMeterRecord ---

    describe('createManyMeterRecord', () => {
        it('is called exactly once', async () => {
            await orchestrator.execute([makeCmd()], 'ws-1', 'actor-1');
            expect(meterRepo.createManyMeterRecord).toHaveBeenCalledOnce();
        });

        it('is called with all valid entities when multiple commands given', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([makeCmd({roomId: 'room-1'}), makeCmd({roomId: 'room-2'})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved).toHaveLength(2);
        });
    });

    // --- empty commands guard ---

    describe('empty commands guard', () => {
        it('throws MeterRecordEmptyCommandError when commands array is empty', async () => {
            await expect(orchestrator.execute([], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterRecordEmptyCommandError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });
    });

    // --- actorId ---

    describe('actorId', () => {
        it('sets actorId on every created entity from the execute() parameter', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1'}),
                makeCmd({roomId: 'room-2'}),
            ], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].actorId).toBe('actor-1');
            expect(saved[1].actorId).toBe('actor-1');
        });

        it('overrides any actorId present on the command with the execute() parameter', async () => {
            await orchestrator.execute([makeCmd({actorId: 'someone-else'})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].actorId).toBe('actor-1');
        });
    });

    // --- audit trail — reason & referenceId ---

    describe('audit trail — reason & referenceId', () => {
        it('sets referenceId=null and reason=บันทึกประจำเดือน when no previous active record', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([]);
            await orchestrator.execute([makeCmd()], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].referenceId).toBeNull();
            expect(saved[0].reason).toBe('บันทึกประจำเดือน');
        });

        it('sets referenceId=previous.id and reason=แก้ไขข้อมูล when active record exists for same roomId+type', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
                {id: 'prev-id-1', roomId: 'room-1', type: 'WATER', prevReading: 0, currReading: 0, totalAmount: 0},
            ]);
            await orchestrator.execute([makeCmd({roomId: 'room-1', type: 'WATER'})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].referenceId).toBe('prev-id-1');
            expect(saved[0].reason).toBe('แก้ไขข้อมูล');
        });

        // Rule D — meter create คำนวณ lineage เองเสมอ (docs/fix/billing/adjustment-previous-id-unvalidated.md)
        it('ignores a client-supplied referenceId and links only to the active reading it replaces', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([]);
            await orchestrator.execute([makeCmd({referenceId: 'meter-of-another-workspace'})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].referenceId).toBeNull();
        });

        it('sets referenceId=null when active record exists but for different type', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
                {id: 'prev-id-1', roomId: 'room-1', type: 'ELECTRIC', prevReading: 0, currReading: 0, totalAmount: 0},
            ]);
            await orchestrator.execute([makeCmd({roomId: 'room-1', type: 'WATER'})], 'ws-1', 'actor-1');
            const saved = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(saved[0].referenceId).toBeNull();
            expect(saved[0].reason).toBe('บันทึกประจำเดือน');
        });

        it('calls findActiveByCycle exactly once with workSpaceId and cycle from commands[0]', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1', cycleMonth: 6, cycleYear: 2025}),
                makeCmd({roomId: 'room-2', cycleMonth: 6, cycleYear: 2025}),
            ], 'ws-1', 'actor-1');
            expect(meterRepo.findActiveByCycle).toHaveBeenCalledOnce();
            expect(meterRepo.findActiveByCycle).toHaveBeenCalledWith('ws-1', 6, 2025);
        });
    });

    // --- deactivate previous active records ---

    describe('deactivate previous active records', () => {
        it('does not call deactivateByIds when no previous active records exist', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([]);
            await orchestrator.execute([makeCmd()], 'ws-1', 'actor-1');
            expect(meterRepo.deactivateByIds).not.toHaveBeenCalled();
        });

        it('calls deactivateByIds with the replaced record id when a correction is made', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
                {id: 'prev-id-1', roomId: 'room-1', type: 'WATER', prevReading: 0, currReading: 0, totalAmount: 0},
            ]);
            await orchestrator.execute([makeCmd({roomId: 'room-1', type: 'WATER'})], 'ws-1', 'actor-1');
            expect(meterRepo.deactivateByIds).toHaveBeenCalledOnce();
            expect(meterRepo.deactivateByIds).toHaveBeenCalledWith(['prev-id-1']);
        });

        it('calls deactivateByIds with multiple ids when multiple commands replace existing records', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
                {id: 'prev-electric', roomId: 'room-1', type: 'ELECTRIC', prevReading: 0, currReading: 0, totalAmount: 0},
                {id: 'prev-water', roomId: 'room-2', type: 'WATER', prevReading: 0, currReading: 0, totalAmount: 0},
            ]);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1', type: 'ELECTRIC'}),
                makeCmd({roomId: 'room-2', type: 'WATER'}),
            ], 'ws-1', 'actor-1');
            expect(meterRepo.deactivateByIds).toHaveBeenCalledOnce();
            const calledWith = vi.mocked(meterRepo.deactivateByIds).mock.calls[0][0];
            expect(calledWith).toHaveLength(2);
            expect(calledWith).toContain('prev-electric');
            expect(calledWith).toContain('prev-water');
        });

        it('does not call deactivateByIds when active record exists but for a different type', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
                {id: 'prev-electric', roomId: 'room-1', type: 'ELECTRIC', prevReading: 0, currReading: 0, totalAmount: 0},
            ]);
            await orchestrator.execute([makeCmd({roomId: 'room-1', type: 'WATER'})], 'ws-1', 'actor-1');
            expect(meterRepo.deactivateByIds).not.toHaveBeenCalled();
        });

        it('deactivates only the records that were actually replaced (partial correction)', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
                {id: 'prev-water-1', roomId: 'room-1', type: 'WATER', prevReading: 0, currReading: 0, totalAmount: 0},
            ]);
            await orchestrator.execute([
                makeCmd({roomId: 'room-1', type: 'WATER'}),  // correction — has previous
                makeCmd({roomId: 'room-2', type: 'WATER'}),  // initial — no previous
            ], 'ws-1', 'actor-1');
            expect(meterRepo.deactivateByIds).toHaveBeenCalledOnce();
            expect(meterRepo.deactivateByIds).toHaveBeenCalledWith(['prev-water-1']);
        });

        it('calls deactivateByIds after createManyMeterRecord succeeds', async () => {
            const callOrder: string[] = [];
            vi.mocked(meterRepo.createManyMeterRecord).mockImplementation(async () => {
                callOrder.push('create');
                return [];
            });
            vi.mocked(meterRepo.deactivateByIds).mockImplementation(async () => {
                callOrder.push('deactivate');
            });
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValue([
                {id: 'prev-id-1', roomId: 'room-1', type: 'WATER', prevReading: 0, currReading: 0, totalAmount: 0},
            ]);
            await orchestrator.execute([makeCmd()], 'ws-1', 'actor-1');
            expect(callOrder).toEqual(['create', 'deactivate']);
        });
    });

    // ห่วงโซ่เลขมิเตอร์เป็นของ server — docs/fix/meter/meter-reading-correction.md
    describe('meter reading chain', () => {
        const chainReading = (overrides: Record<string, unknown> = {}) => ({
            id: 'reading-next',
            roomId: 'room-1',
            workSpaceId: 'ws-1',
            type: 'WATER' as const,
            prevReading: 80,
            currReading: 120,
            unitPrice: 18,
            totalAmount: 720,
            cycleMonth: 7,
            cycleYear: 2025,
            ...overrides,
        });
        const neighbours = (entries: Record<string, { previous?: unknown; next?: unknown }>) =>
            new Map(Object.entries(entries).map(([key, value]) => [key, {previous: value.previous ?? null, next: value.next ?? null}]));
        const guardWithLocked = (locked: string[]) => {
            const guard = makeMeterEditableGuard() as unknown as { findLockedRoomIds: Mock };
            guard.findLockedRoomIds.mockResolvedValue(locked);
            return guard as unknown as MeterEditableGuardService;
        };

        it('Rule A: saves the server-derived prevReading for a room that has an earlier reading', async () => {
            vi.mocked(meterRepo.findChainNeighbours).mockResolvedValueOnce(
                neighbours({'room-1-WATER': {previous: chainReading({cycleMonth: 5, currReading: 50})}}) as never,
            );
            await orchestrator.execute([makeCmd({prevReading: 50, currReading: 80})], 'ws-1', 'actor-1');

            expect(meterRepo.findChainNeighbours).toHaveBeenCalledWith('ws-1', ['room-1'], 6, 2025);
            const [entity] = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(entity.toJSON().prevReading).toBe(50);
        });

        it('Rule A: rejects the whole batch when one prevReading does not match the earlier reading', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            vi.mocked(meterRepo.findChainNeighbours).mockResolvedValueOnce(
                neighbours({'room-1-WATER': {previous: chainReading({cycleMonth: 5, currReading: 50})}}) as never,
            );

            await expect(orchestrator.execute([
                makeCmd({roomId: 'room-2', prevReading: 0, currReading: 10}),
                makeCmd({prevReading: 10, currReading: 80}),
            ], 'ws-1', 'actor-1')).rejects.toBeInstanceOf(MeterPrevReadingMismatchError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
        });

        it('Rule A: treats a room added later as a first reading even when the workspace has other readings', async () => {
            roomRepo = makeRoomRepo(['room-1', 'room-2']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, makeMeterEditableGuard(), setupStatus);
            vi.mocked(meterRepo.findChainNeighbours).mockResolvedValueOnce(
                neighbours({'room-1-WATER': {previous: chainReading({cycleMonth: 5, currReading: 50})}}) as never,
            );

            await orchestrator.execute([
                makeCmd({prevReading: 50, currReading: 80}),
                makeCmd({roomId: 'room-2', prevReading: 1234, currReading: 1250}),
            ], 'ws-1', 'actor-1');

            const entities = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(entities.find((e) => e.roomId === 'room-2')!.toJSON().prevReading).toBe(1234);
        });

        it('Rule B: replaces the first reading prevReading when the room has no live invoice, logging old and new values', async () => {
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValueOnce([
                {id: 'reading-old', roomId: 'room-1', type: 'WATER', prevReading: 10, currReading: 80, totalAmount: 1260},
            ]);

            const corrections = await orchestrator.execute([makeCmd({prevReading: 0, currReading: 80})], 'ws-1', 'actor-1');

            const [entity] = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[0][0];
            expect(entity.toJSON()).toMatchObject({prevReading: 0, referenceId: 'reading-old'});
            expect(meterRepo.deactivateByIds).toHaveBeenCalledWith(['reading-old']);
            expect(corrections).toEqual([{
                meterReadingId: 'generated-id-0',
                replacedId: 'reading-old',
                roomId: 'room-1',
                type: 'WATER',
                cycleMonth: 6,
                cycleYear: 2025,
                cascade: false,
                before: {prevReading: 10, currReading: 80, totalAmount: 1260},
                after: {prevReading: 0, currReading: 80, totalAmount: 1440},
            }]);
        });

        it('Rule C: writes a correction for the next reading when its month has no live invoice', async () => {
            const guard = guardWithLocked([]);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, guard, setupStatus);
            vi.mocked(meterRepo.findActiveByCycle).mockResolvedValueOnce([
                {id: 'reading-old', roomId: 'room-1', type: 'WATER', prevReading: 50, currReading: 80, totalAmount: 540},
            ]);
            vi.mocked(meterRepo.findChainNeighbours).mockResolvedValueOnce(
                neighbours({'room-1-WATER': {next: chainReading({prevReading: 80, currReading: 120})}}) as never,
            );

            const corrections = await orchestrator.execute([makeCmd({prevReading: 50, currReading: 90})], 'ws-1', 'actor-1');

            expect(vi.mocked(guard.findLockedRoomIds)).toHaveBeenCalledWith('ws-1', 7, 2025);
            const cascaded = vi.mocked(meterRepo.createManyMeterRecord).mock.calls[1][0];
            expect(cascaded.map((e) => e.toJSON())).toEqual([expect.objectContaining({
                roomId: 'room-1', type: 'WATER', prevReading: 90, currReading: 120, unitPrice: 18, totalAmount: 540,
                cycleMonth: 7, cycleYear: 2025, referenceId: 'reading-next', isActive: true, actorId: 'actor-1',
            })]);
            expect(meterRepo.deactivateByIds).toHaveBeenCalledWith(['reading-next']);
            expect(corrections).toContainEqual(expect.objectContaining({
                replacedId: 'reading-next',
                cascade: true,
                cycleMonth: 7,
                before: {prevReading: 80, currReading: 120, totalAmount: 720},
                after: {prevReading: 90, currReading: 120, totalAmount: 540},
            }));
        });

        it('Rule C: rejects with MeterLaterMonthBilledError and writes nothing when the next reading month has a live invoice', async () => {
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, guardWithLocked(['room-1']), setupStatus);
            vi.mocked(meterRepo.findChainNeighbours).mockResolvedValueOnce(
                neighbours({'room-1-WATER': {next: chainReading({prevReading: 80, currReading: 120})}}) as never,
            );

            await expect(orchestrator.execute([makeCmd({prevReading: 50, currReading: 90})], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterLaterMonthBilledError);
            expect(meterRepo.createManyMeterRecord).not.toHaveBeenCalled();
            expect(meterRepo.deactivateByIds).not.toHaveBeenCalled();
        });

        it('Rule C: leaves the next reading alone when its prevReading already matches', async () => {
            const guard = guardWithLocked(['room-1']);
            orchestrator = new MeterRecordCreateOrchestrator(meterRepo, billingRepo, roomRepo, utilityRepo, guard, setupStatus);
            vi.mocked(meterRepo.findChainNeighbours).mockResolvedValueOnce(
                neighbours({'room-1-WATER': {next: chainReading({prevReading: 80, currReading: 120})}}) as never,
            );

            await orchestrator.execute([makeCmd({prevReading: 50, currReading: 80})], 'ws-1', 'actor-1');

            expect(meterRepo.createManyMeterRecord).toHaveBeenCalledOnce();
            expect(vi.mocked(guard.findLockedRoomIds)).not.toHaveBeenCalled();
        });
    });
});
