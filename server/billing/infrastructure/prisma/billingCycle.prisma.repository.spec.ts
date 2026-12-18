import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingCyclePrismaRepository} from './billingCycle.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';
import {calendarMonthPeriod} from '@/server/billing/domain/repositories/billingCycle.repository';

const makeDecimal = (value: number) => ({toNumber: () => value});

const WORKSPACE_ID = 'ws-1';
const ROOM_ID = 'room-1';
const ROOMS = [{id: ROOM_ID, baseRent: 5000}];

describe('BillingCyclePrismaRepository — fetchGenerationData', () => {
    let prisma: PrismaClient;
    let repo: BillingCyclePrismaRepository;

    beforeEach(() => {
        prisma = {
            room: {findMany: vi.fn().mockResolvedValue([{id: ROOM_ID, baseRent: makeDecimal(5000)}])},
            commonExpense: {findMany: vi.fn().mockResolvedValue([])},
            meterReading: {findMany: vi.fn().mockResolvedValue([])},
            roomSubscription: {findMany: vi.fn().mockResolvedValue([])},
            adjustment: {findMany: vi.fn().mockResolvedValue([])},
            specialCharge: {findMany: vi.fn().mockResolvedValue([])},
        } as unknown as PrismaClient;
        repo = new BillingCyclePrismaRepository(prisma);
    });

    // Rule A/B (docs/fix/billing/generation-and-revise-integrity.md Fix 1) — the query itself must exclude
    // deactivated (soft-replaced) room subscriptions (phase 5b: the 3 generation reads are now one batched read)
    it('queries roomSubscription with isActive: true', async () => {
        await repo.fetchGenerationData(WORKSPACE_ID, ROOMS, calendarMonthPeriod(7, 2026));

        expect(prisma.roomSubscription.findMany).toHaveBeenCalledWith({
            where: {workSpaceId: WORKSPACE_ID, roomId: {in: [ROOM_ID]}, isActive: true, deletedAt: null},
        });
    });

    // Fix 2 (docs/fix/billing/generation-and-revise-integrity.md) — meterReading belongs to server/meter, not
    // billing; the repository must not touch it directly at all anymore (the orchestrator merges it in via
    // IMeterReadingRepository.findByCycle() instead)
    it('never queries meterReading directly (moved to IMeterReadingRepository, a cross-domain contract)', async () => {
        await repo.fetchGenerationData(WORKSPACE_ID, ROOMS, calendarMonthPeriod(7, 2026));

        expect(prisma.meterReading.findMany).not.toHaveBeenCalled();
    });

    it('always returns meterReadings: [] (merging is the orchestrator\'s responsibility now)', async () => {
        const data = await repo.fetchGenerationData(WORKSPACE_ID, ROOMS, calendarMonthPeriod(7, 2026));

        expect(data.rooms[0].meterReadings).toEqual([]);
    });

    it('excludes a deactivated (soft-replaced) room subscription from the returned generation data', async () => {
        vi.mocked(prisma.roomSubscription.findMany).mockImplementation(((args: any) => {
            // simulate the DB honoring the where clause the repository sends
            if (args.where.isActive === true) {
                return Promise.resolve([{id: 'sub-new-1', roomId: ROOM_ID, name: 'Wifi', amount: makeDecimal(300)}]);
            }
            return Promise.resolve([
                {id: 'sub-old-1', roomId: ROOM_ID, name: 'Wifi', amount: makeDecimal(250)},
                {id: 'sub-new-1', roomId: ROOM_ID, name: 'Wifi', amount: makeDecimal(300)},
            ]);
        }) as any);

        const data = await repo.fetchGenerationData(WORKSPACE_ID, ROOMS, calendarMonthPeriod(7, 2026));

        expect(data.rooms[0].subscriptions).toEqual([{id: 'sub-new-1', name: 'Wifi', amount: 300}]);
    });
});

describe('BillingCyclePrismaRepository — meterReading cross-domain boundary (Fix 2)', () => {
    it('never queries meterReading and returns meterReadings: [] for every room', async () => {
        const prisma = {
            commonExpense: {findMany: vi.fn().mockResolvedValue([])},
            meterReading: {findMany: vi.fn().mockResolvedValue([])},
            roomSubscription: {findMany: vi.fn().mockResolvedValue([])},
            adjustment: {findMany: vi.fn().mockResolvedValue([])},
            specialCharge: {findMany: vi.fn().mockResolvedValue([])},
        } as unknown as PrismaClient;

        const data = await new BillingCyclePrismaRepository(prisma)
            .fetchGenerationData(WORKSPACE_ID, ROOMS, {month: 7, year: 2026, from: new Date('2026-07-01'), to: new Date('2026-08-01')});

        expect(prisma.meterReading.findMany).not.toHaveBeenCalled();
        expect(data.rooms[0].meterReadings).toEqual([]);
    });
});
