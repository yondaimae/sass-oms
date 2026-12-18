import {describe, it, expect, vi} from 'vitest';
import {MeterReadingRepriceOrchestrator} from './meterReadingReprice.orchestrator';
import {MeterRecordEntity} from '@/server/meter/domain/entities/meterRecord.entity';

const reading = (id: string, roomId: string, unitPrice: number) => MeterRecordEntity.create({
    id, roomId, workSpaceId: 'ws-1', type: 'WATER', prevReading: 10, currReading: 23.5, unitPrice,
    cycleMonth: 10, cycleYear: 2026, isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'recorder',
});

const command = {
    workSpaceId: 'ws-1', type: 'WATER' as const, cycleMonth: 10, cycleYear: 2026, newPrice: 7, excludeRoomIds: ['room-2'],
    reason: 'เปลี่ยนอัตราค่าน้ำ 8.00 → 7.00 เริ่มใช้ 10/2026', actorId: 'owner-1',
};

const makeRepo = (readings: MeterRecordEntity[]) => ({
    findActiveByCycleAndType: vi.fn().mockResolvedValue(readings),
    createManyMeterRecord: vi.fn().mockImplementation(async (entities: MeterRecordEntity[]) => entities),
    deactivateByIds: vi.fn().mockResolvedValue(undefined),
});

// Rule A / D — docs/fix/billing/rate-change-flow.md
describe('MeterReadingRepriceOrchestrator', () => {
    it('Rule A: writes new reading versions with the new price and total, pointing at the old ones', async () => {
        const repo = makeRepo([reading('m1', 'room-1', 8)]);

        await new MeterReadingRepriceOrchestrator(repo as never).execute(command);

        const [created] = repo.createManyMeterRecord.mock.calls[0][0] as MeterRecordEntity[];
        expect(created.toJSON()).toMatchObject({
            roomId: 'room-1', type: 'WATER', prevReading: 10, currReading: 23.5, unitPrice: 7, totalAmount: 94.5,
            cycleMonth: 10, cycleYear: 2026, isActive: true, referenceId: 'm1', workSpaceId: 'ws-1',
        });
        expect(created.id).toBeUndefined();
        expect(repo.deactivateByIds).toHaveBeenCalledWith(['m1']);
    });

    it('Rule D: records the owner\'s choice as the reason and the owner as the actor on each repriced reading', async () => {
        const repo = makeRepo([reading('m1', 'room-1', 8)]);

        await new MeterReadingRepriceOrchestrator(repo as never).execute(command);

        const [created] = repo.createManyMeterRecord.mock.calls[0][0] as MeterRecordEntity[];
        expect(created.reason).toBe(command.reason);
        expect(created.actorId).toBe('owner-1');
    });

    it('Rule A: never reprices a published room or a reading already at the new price', async () => {
        const repo = makeRepo([reading('m1', 'room-1', 8), reading('m2', 'room-2', 8), reading('m3', 'room-3', 7)]);

        const result = await new MeterReadingRepriceOrchestrator(repo as never).execute(command);

        const created = repo.createManyMeterRecord.mock.calls[0][0] as MeterRecordEntity[];
        expect(created.map((e) => e.referenceId)).toEqual(['m1']);
        expect(repo.deactivateByIds).toHaveBeenCalledWith(['m1']);
        expect(result).toEqual({repricedCount: 1});
    });

    it('writes nothing when no reading needs a new price', async () => {
        const repo = makeRepo([reading('m3', 'room-3', 7)]);

        expect(await new MeterReadingRepriceOrchestrator(repo as never).execute(command)).toEqual({repricedCount: 0});
        expect(repo.createManyMeterRecord).not.toHaveBeenCalled();
        expect(repo.deactivateByIds).not.toHaveBeenCalled();
    });

    it('fails without deactivating anything when the new versions could not be written', async () => {
        const repo = makeRepo([reading('m1', 'room-1', 8)]);
        repo.createManyMeterRecord.mockResolvedValueOnce(null);

        await expect(new MeterReadingRepriceOrchestrator(repo as never).execute(command)).rejects.toThrow();
        expect(repo.deactivateByIds).not.toHaveBeenCalled();
    });
});
