import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest';
import {MeterRecordCreateOrchestrator} from './meterRecordCreate.orchestrator';
import {IBillingConfigRepository} from '@/server/meter/domain/contracts/billingConfig.repository';
import {IRoomRepository} from '@/server/meter/domain/contracts/rooms.repository';
import {IUtilitySettingRepository} from '@/server/meter/domain/contracts/utilitySetting.repository';
import {IBillingCycleUpdateRepository} from '@/server/meter/domain/contracts/billingCycleUpdate.repository';
import {IMeterRecordRepository, MeterChainNeighbourMap, MeterRecordRevisionSource} from '@/server/meter/domain/repositories/meterRecord.repository';
import {MeterRecordEntity} from '@/server/meter/domain/entities/meterRecord.entity';
import {
    IResponseListMeterRecord,
    RequestListMeterRecordCommand,
} from '@/server/meter/applications/dto/meterRecord.dto';
import {MeterRecordCutOffDayError, MeterRecordMixedCycleError, MeterUtilityRateNotConfiguredError} from '@/server/meter/domain/errors/meter.error';
import {MeterEditableGuardService} from '@/server/meter/domain/services/meterEditableGuard.service';

// --- In-memory implementations ---

class InMemoryBillingConfigRepository implements IBillingConfigRepository {
    constructor(private readonly cutOffDay: number) {}

    async findByWorkSpaceId(_workSpaceId: string): Promise<{cutOffDay: number}> {
        return {cutOffDay: this.cutOffDay};
    }
}

class InMemoryRoomRepository implements IRoomRepository {
    constructor(private readonly validIds: string[]) {}

    async findExistByIds(ids: string[], _workSpaceId: string): Promise<string[]> {
        return ids.filter(id => this.validIds.includes(id));
    }

    async findLiveIdsByWorkSpaceId(_workSpaceId: string): Promise<string[]> {
        return this.validIds;
    }
}

class InMemoryUtilitySettingRepository implements IUtilitySettingRepository {
    constructor(private readonly prices: Record<string, number>) {}

    async findForCycle(_workSpaceId: string, type: 'ELECTRIC' | 'WATER', _cycleMonth: number, _cycleYear: number): Promise<{unitPrice: number} | null> {
        const price = this.prices[type];
        return price !== undefined ? {unitPrice: price} : null;
    }
}

class InMemoryMeterRecordRepository implements IMeterRecordRepository {
    public readonly saved: MeterRecordEntity[] = [];
    private idCounter = 0;

    async create(data: MeterRecordEntity): Promise<MeterRecordEntity | null> {
        const entity = MeterRecordEntity.create({...data.toJSON(), id: `id-${++this.idCounter}`});
        this.saved.push(entity);
        return entity;
    }

    async createManyMeterRecord(data: MeterRecordEntity[]): Promise<MeterRecordEntity[] | null> {
        const created: MeterRecordEntity[] = [];
        for (const entity of data) {
            const entityWithId = MeterRecordEntity.create({...entity.toJSON(), id: `id-${++this.idCounter}`});
            this.saved.push(entityWithId);
            created.push(entityWithId);
        }
        return created;
    }

    async list(_request: RequestListMeterRecordCommand, _roomIds: string[]): Promise<IResponseListMeterRecord> {
        return {total: this.saved.length, data: this.saved.map(e => ({...e.toJSON(), isActive: e.isActive}))};
    }

    async findExistByCycle(_roomId: string, _cycleMonth: number, _cycleYear: number, _type: string): Promise<boolean> {
        return false;
    }

    async findActiveByCycle(_workSpaceId: string, _cycleMonth: number, _cycleYear: number) {
        return [];
    }

    // ทุกห้องในเทสนี้เป็นเลขแรก (ไม่มีเลขก่อน/หลัง)
    async findChainNeighbours(_workSpaceId: string, _roomIds: string[], _cycleMonth: number, _cycleYear: number): Promise<MeterChainNeighbourMap> {
        return new Map();
    }

    async deactivateByIds(_ids: string[]): Promise<void> {
    }

    async findLatestActiveCycle(_workSpaceId: string, _type: 'ELECTRIC' | 'WATER') {
        return null;
    }

    async findActiveByCycleAndType(_workSpaceId: string, _type: 'ELECTRIC' | 'WATER', _cycleMonth: number, _cycleYear: number) {
        return [];
    }

    async findByCycle(_workSpaceId: string, _roomId: string[], _cycleMonth: number, _cycleYear: number) {
        return [];
    }

    async findLiveById(_id: string, _workSpaceId: string): Promise<MeterRecordRevisionSource | null> {
        return null;
    }

    async reviseCorrection(_existing: MeterRecordRevisionSource, _command: {
        newPrevReading: number;
        newCurrReading: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{sourceId: string; amount: number}> {
        throw new Error('not implemented in this test double');
    }

    async createForInvoice(_command: {
        roomId: string;
        type: 'ELECTRIC' | 'WATER';
        prevReading: number;
        currReading: number;
        unitPrice: number;
        cycleMonth: number;
        cycleYear: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{sourceId: string; amount: number}> {
        throw new Error('not implemented in this test double');
    }
}

// --- Helpers ---

const makeBillingCycleRepo = (): IBillingCycleUpdateRepository => ({
    findRoomIdsWithLiveInvoice: vi.fn().mockResolvedValue([]),
});

const buildOrchestrator = (
    cutOffDay: number,
    validRoomIds: string[],
    prices: Record<string, number>,
    meterRepo: InMemoryMeterRecordRepository,
) => new MeterRecordCreateOrchestrator(
    meterRepo,
    new InMemoryBillingConfigRepository(cutOffDay),
    new InMemoryRoomRepository(validRoomIds),
    new InMemoryUtilitySettingRepository(prices),
    new MeterEditableGuardService(makeBillingCycleRepo()),
    {isSetupComplete: async () => true},
);

const baseCommand = {
    roomId: 'room-1',
    type: 'WATER' as const,
    prevReading: 50,
    currReading: 80,
    unitPrice: 999,
    cycleMonth: 6,
    cycleYear: 2025,
    isActive: false,
    reason: 'บันทึกประจำเดือน',
    referenceId: 'ref-1',
};

// --- Tests ---

describe('MeterRecordCreate — integration (in-memory)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2025, 5, 20)); // day=20, month=6, year=2025
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // --- cutOffDay gate ---

    describe('cutOffDay gate', () => {
        it('creates records when cutOffDay is 0 (no restriction)', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([baseCommand], 'ws-1', 'actor-1');
            expect(meterRepo.saved).toHaveLength(1);
            expect(meterRepo.saved[0].roomId).toBe('room-1');
        });

        it('throws MeterRecordCutOffDayError and saves nothing when nowDay < cutOffDay', async () => {
            vi.setSystemTime(new Date(2025, 5, 5)); // day=5
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(15, ['room-1'], {WATER: 18}, meterRepo);
            await expect(orchestrator.execute([baseCommand], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterRecordCutOffDayError);
            expect(meterRepo.saved).toHaveLength(0);
        });

        it('creates records when nowDay equals cutOffDay', async () => {
            vi.setSystemTime(new Date(2025, 5, 15)); // day=15
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(15, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([baseCommand], 'ws-1', 'actor-1');
            expect(meterRepo.saved).toHaveLength(1);
        });

        it('creates records when nowDay is after cutOffDay', async () => {
            vi.setSystemTime(new Date(2025, 5, 20)); // day=20, cutOff=15
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(15, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([baseCommand], 'ws-1', 'actor-1');
            expect(meterRepo.saved).toHaveLength(1);
        });
    });

    // --- room filtering ---

    describe('room filtering', () => {
        it('only persists records for valid roomIds', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([
                {...baseCommand, roomId: 'room-1'},
                {...baseCommand, roomId: 'room-x'},
            ], 'ws-1', 'actor-1');
            expect(meterRepo.saved).toHaveLength(1);
            expect(meterRepo.saved[0].roomId).toBe('room-1');
        });

        it('persists nothing when all roomIds are invalid', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, [], {WATER: 18}, meterRepo);
            await orchestrator.execute([baseCommand], 'ws-1', 'actor-1');
            expect(meterRepo.saved).toHaveLength(0);
        });

        it('persists all records when all roomIds are valid', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1', 'room-2'], {WATER: 18}, meterRepo);
            await orchestrator.execute([
                {...baseCommand, roomId: 'room-1'},
                {...baseCommand, roomId: 'room-2'},
            ], 'ws-1', 'actor-1');
            expect(meterRepo.saved).toHaveLength(2);
        });
    });

    // --- unitPrice resolution ---

    describe('unitPrice resolution', () => {
        it('overrides command unitPrice with UtilitySetting price for WATER', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([{...baseCommand, unitPrice: 999}], 'ws-1', 'actor-1');
            expect(meterRepo.saved[0].unitPrice).toBe(18);
        });

        it('overrides command unitPrice with UtilitySetting price for ELECTRIC', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {ELECTRIC: 7.5}, meterRepo);
            await orchestrator.execute([{...baseCommand, type: 'ELECTRIC', unitPrice: 999}], 'ws-1', 'actor-1');
            expect(meterRepo.saved[0].unitPrice).toBe(7.5);
        });

        // BR-51 — docs/fix/business-rules/phase1-br-fixes.md
        it('BR-51: refuses to record a type whose rate is not configured (never uses the client price)', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {}, meterRepo);
            await expect(orchestrator.execute([{...baseCommand, unitPrice: 42}], 'ws-1', 'actor-1'))
                .rejects.toBeInstanceOf(MeterUtilityRateNotConfiguredError);
            expect(meterRepo.saved).toEqual([]);
        });

        it('applies correct per-type price for mixed ELECTRIC and WATER commands', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1', 'room-2'], {ELECTRIC: 7.5, WATER: 18}, meterRepo);
            await orchestrator.execute([
                {...baseCommand, roomId: 'room-1', type: 'ELECTRIC', prevReading: 100, currReading: 110},
                {...baseCommand, roomId: 'room-2', type: 'WATER', prevReading: 50, currReading: 80},
            ], 'ws-1', 'actor-1');
            const electric = meterRepo.saved.find(e => e.roomId === 'room-1')!;
            const water = meterRepo.saved.find(e => e.roomId === 'room-2')!;
            expect(electric.unitPrice).toBe(7.5);
            expect(water.unitPrice).toBe(18);
        });
    });

    // --- totalAmount calculation ---

    describe('totalAmount calculation', () => {
        it('calculates totalAmount = (currReading - prevReading) * unitPrice', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {WATER: 18}, meterRepo);
            // (80 - 50) * 18 = 540
            await orchestrator.execute([{...baseCommand, prevReading: 50, currReading: 80}], 'ws-1', 'actor-1');
            expect(meterRepo.saved[0].totalAmount).toBe(540);
        });

        it('computes independent totalAmount per command', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1', 'room-2'], {ELECTRIC: 7.5, WATER: 18}, meterRepo);
            await orchestrator.execute([
                {...baseCommand, roomId: 'room-1', type: 'ELECTRIC', prevReading: 100, currReading: 110},
                {...baseCommand, roomId: 'room-2', type: 'WATER', prevReading: 50, currReading: 80},
            ], 'ws-1', 'actor-1');
            const electric = meterRepo.saved.find(e => e.roomId === 'room-1')!;
            const water = meterRepo.saved.find(e => e.roomId === 'room-2')!;
            expect(electric.totalAmount).toBe((110 - 100) * 7.5); // 75
            expect(water.totalAmount).toBe((80 - 50) * 18);       // 540
        });
    });

    // --- cycle period ---

    describe('cycle period', () => {
        it('preserves cycleMonth and cycleYear from the command', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([{...baseCommand, cycleMonth: 3, cycleYear: 2024}], 'ws-1', 'actor-1');
            expect(meterRepo.saved[0].cycleMonth).toBe(3);
            expect(meterRepo.saved[0].cycleYear).toBe(2024);
        });

        // Rule E (docs/fix/meter/meter-record-write-integrity.md) — batch ต้องเป็น cycle เดียว ไม่บันทึกอะไรเลยถ้าปนกัน
        it('rejects a batch that mixes cycle periods and saves nothing', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1', 'room-2'], {WATER: 18}, meterRepo);
            await expect(orchestrator.execute([
                {...baseCommand, roomId: 'room-1', cycleMonth: 1, cycleYear: 2024},
                {...baseCommand, roomId: 'room-2', cycleMonth: 12, cycleYear: 2025},
            ], 'ws-1', 'actor-1')).rejects.toBeInstanceOf(MeterRecordMixedCycleError);
            expect(meterRepo.saved).toHaveLength(0);
        });
    });

    // --- entity integrity ---

    describe('entity integrity', () => {
        it('persisted entity retains all command fields', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([baseCommand], 'ws-1', 'actor-1');
            const entity = meterRepo.saved[0];
            expect(entity.roomId).toBe('room-1');
            expect(entity.type).toBe('WATER');
            expect(entity.prevReading).toBe(50);
            expect(entity.currReading).toBe(80);
        });

        it('saved entity is a valid MeterRecordEntity instance', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([baseCommand], 'ws-1', 'actor-1');
            expect(meterRepo.saved[0]).toBeInstanceOf(MeterRecordEntity);
        });

        it('persisted entity carries the actorId passed to execute()', async () => {
            const meterRepo = new InMemoryMeterRecordRepository();
            const orchestrator = buildOrchestrator(0, ['room-1'], {WATER: 18}, meterRepo);
            await orchestrator.execute([baseCommand], 'ws-1', 'actor-1');
            expect(meterRepo.saved[0].actorId).toBe('actor-1');
        });
    });
});
