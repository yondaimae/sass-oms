import {describe, it, expect, vi, beforeEach} from 'vitest';
import {UtilitySettingUpdateOrchestrator} from './utilitySettingUpdate.orchestrator';
import {IUtilitySettingRepository} from '@/server/billing/domain/repositories/utilitySetting.repository';
import {IMeterRateChangeRepository} from '@/server/billing/domain/contracts/meterRateChange.repository';
import {UtilitySettingEntity} from '@/server/billing/domain/entities/utilitySetting.entity';
import {
    UtilityRateEffectiveMonthRequiredError,
    UtilitySettingChangedError,
} from '@/server/billing/domain/errors/utility.error';

const head = UtilitySettingEntity.create({id: 'us-1', workSpaceId: 'ws-1', type: 'WATER', unitPrice: 8, isActive: true});

const makeRepo = (): IUtilitySettingRepository => ({
    findForCycle: vi.fn(),
    findChainHead: vi.fn().mockResolvedValue(head),
    create: vi.fn(),
    list: vi.fn(),
    update: vi.fn().mockImplementation(async (entity: UtilitySettingEntity) => entity),
    softDelete: vi.fn(),
    existsByWorkSpaceId: vi.fn(),
});

const makeMeter = (latest: { cycleMonth: number; cycleYear: number } | null = {cycleMonth: 10, cycleYear: 2026}): IMeterRateChangeRepository => ({
    findLatestReadingCycle: vi.fn().mockResolvedValue(latest),
    countRepriceable: vi.fn(),
    repriceReadings: vi.fn().mockResolvedValue({repricedCount: 3}),
});

const makeInvoices = (publishedRoomIds: string[] = ['room-9']) => ({
    findPublishedRoomIds: vi.fn().mockResolvedValue(publishedRoomIds),
});

const command = (effectiveFrom?: 'LATEST_READING_MONTH' | 'NEXT_MONTH', isActive = true) =>
    ({id: 'us-1', type: 'WATER' as const, unitPrice: 7, isActive, effectiveFrom});

const savedRate = (repo: IUtilitySettingRepository) => vi.mocked(repo.update).mock.calls[0][0].toJSON();

// docs/fix/billing/rate-change-flow.md
describe('UtilitySettingUpdateOrchestrator', () => {
    let repo: IUtilitySettingRepository;
    let meter: IMeterRateChangeRepository;
    let invoices: ReturnType<typeof makeInvoices>;

    const run = (cmd: ReturnType<typeof command>) =>
        new UtilitySettingUpdateOrchestrator(repo, invoices, meter).execute(cmd, 'ws-1', 'owner-1');

    beforeEach(() => {
        repo = makeRepo();
        meter = makeMeter();
        invoices = makeInvoices();
    });

    describe('Rule A — starts in the latest reading month', () => {
        it('Rule A: reprices the latest reading month in rooms without a published or paid bill', async () => {
            await run(command('LATEST_READING_MONTH'));

            expect(invoices.findPublishedRoomIds).toHaveBeenCalledWith('ws-1', 10, 2026);
            expect(meter.repriceReadings).toHaveBeenCalledWith(expect.objectContaining({
                workSpaceId: 'ws-1', type: 'WATER', cycleMonth: 10, cycleYear: 2026, newPrice: 7, actorId: 'owner-1',
            }));
            expect(savedRate(repo).effectiveFromCycle).toBe(202610);
        });

        it('Rule A: never reprices a room whose bill is published or paid', async () => {
            invoices = makeInvoices(['room-2', 'room-5']);

            await run(command('LATEST_READING_MONTH'));

            expect(vi.mocked(meter.repriceReadings).mock.calls[0][0].excludeRoomIds).toEqual(['room-2', 'room-5']);
        });

        it('Rule A: finds the latest reading month itself instead of trusting the dialog', async () => {
            meter = makeMeter({cycleMonth: 11, cycleYear: 2026});

            await run({...command('LATEST_READING_MONTH'), cycleMonth: 9, cycleYear: 2026} as never);

            expect(vi.mocked(meter.repriceReadings).mock.calls[0][0]).toMatchObject({cycleMonth: 11, cycleYear: 2026});
            expect(savedRate(repo).effectiveFromCycle).toBe(202611);
        });

        it('does not reprice when the new rate is switched off (a switched-off rate means not configured)', async () => {
            await run(command('LATEST_READING_MONTH', false));

            expect(meter.repriceReadings).not.toHaveBeenCalled();
        });

        it('writes no reading when the rate itself could not be saved', async () => {
            vi.mocked(repo.update).mockResolvedValueOnce(null);

            await expect(run(command('LATEST_READING_MONTH'))).rejects.toBeInstanceOf(UtilitySettingChangedError);
            expect(meter.repriceReadings).not.toHaveBeenCalled();
        });
    });

    describe('Rule B — starts the month after', () => {
        it('Rule B: leaves every reading of the latest month unchanged', async () => {
            await run(command('NEXT_MONTH'));

            expect(meter.repriceReadings).not.toHaveBeenCalled();
            expect(savedRate(repo).effectiveFromCycle).toBe(202611);
        });

        it('Rule B: the month after December is January of the next year', async () => {
            meter = makeMeter({cycleMonth: 12, cycleYear: 2026});

            await run(command('NEXT_MONTH'));

            expect(savedRate(repo).effectiveFromCycle).toBe(202701);
        });
    });

    describe('Rule C — asks for a month only when readings exist', () => {
        it('Rule C: needs no month when the type has no readings yet', async () => {
            meter = makeMeter(null);

            await run(command());

            expect(savedRate(repo).effectiveFromCycle).toBeNull();
            expect(meter.repriceReadings).not.toHaveBeenCalled();
        });

        it('Rule C: refuses to save without a start month when readings exist', async () => {
            await expect(run(command())).rejects.toBeInstanceOf(UtilityRateEffectiveMonthRequiredError);
            expect(repo.update).not.toHaveBeenCalled();
        });
    });

    describe('Rule D — audit trail', () => {
        it('Rule D: records the actor, start month and choice on the new rate version, linked to the old one', async () => {
            await run(command('NEXT_MONTH'));

            expect(savedRate(repo)).toMatchObject({
                id: 'us-1', unitPrice: 7, actorId: 'owner-1', effectiveFromCycle: 202611, reason: 'เริ่มใช้ 11/2026 (เดือนถัดไป)',
            });
        });

        it('Rule D: records the old and new price and the start month as the reason on each repriced reading', async () => {
            await run(command('LATEST_READING_MONTH'));

            expect(savedRate(repo).reason).toBe('เริ่มใช้ 10/2026 (เดือนล่าสุดที่จดมิเตอร์)');
            expect(vi.mocked(meter.repriceReadings).mock.calls[0][0].reason).toBe('เปลี่ยนอัตราค่าน้ำ 8.00 → 7.00 เริ่มใช้ 10/2026');
        });

        // docs/fix/billing/unit-price-four-decimals.md — ราคาใน reason แสดงตามที่กรอก 2-4 ตำแหน่ง ไม่ปัดเหลือ 2
        it('shows a 4-decimal rate as entered in the repriced reading reason', async () => {
            await run({...command('LATEST_READING_MONTH'), unitPrice: 4.7048});

            expect(vi.mocked(meter.repriceReadings).mock.calls[0][0].reason).toBe('เปลี่ยนอัตราค่าน้ำ 8.00 → 4.7048 เริ่มใช้ 10/2026');
        });

        it('returns the old price, the start month and how many readings were repriced', async () => {
            expect(await run(command('LATEST_READING_MONTH'))).toEqual({
                id: 'us-1', previousUnitPrice: 8, effectiveFromCycle: 202610, repricedCount: 3,
            });
        });
    });

    it('refuses to change a rate that is no longer the latest version', async () => {
        vi.mocked(repo.findChainHead).mockResolvedValueOnce(
            UtilitySettingEntity.create({id: 'us-2', workSpaceId: 'ws-1', type: 'WATER', unitPrice: 9, isActive: true}),
        );

        await expect(run(command('NEXT_MONTH'))).rejects.toBeInstanceOf(UtilitySettingChangedError);
        expect(repo.update).not.toHaveBeenCalled();
    });
});
