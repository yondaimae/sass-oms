import {describe, it, expect, vi} from 'vitest';
import {MeterRepriceableCountReadOrchestrator} from './meterRepriceableCountRead.orchestrator';
import {MeterRecordEntity} from '@/server/meter/domain/entities/meterRecord.entity';

const reading = (id: string, roomId: string, unitPrice: number) => MeterRecordEntity.create({
    id, roomId, workSpaceId: 'ws-1', type: 'WATER', prevReading: 10, currReading: 20, unitPrice,
    cycleMonth: 10, cycleYear: 2026, isActive: true, reason: 'บันทึกประจำเดือน', referenceId: null, actorId: 'a',
});

const scope = {workSpaceId: 'ws-1', type: 'WATER' as const, cycleMonth: 10, cycleYear: 2026, newPrice: 7, excludeRoomIds: ['room-3']};

// ตัวเลขใน dialog — เลขของเดือนนั้นที่ราคาจะเปลี่ยนจริง (docs/fix/billing/rate-change-flow.md Rule A / C)
describe('MeterRepriceableCountReadOrchestrator', () => {
    it('Rule A: counts readings at a different price, leaving out published rooms and readings already at the new price', async () => {
        const repo = {findActiveByCycleAndType: vi.fn().mockResolvedValue([
            reading('m1', 'room-1', 8), reading('m2', 'room-2', 8), reading('m3', 'room-3', 8), reading('m4', 'room-4', 7),
        ])};

        const result = await new MeterRepriceableCountReadOrchestrator(repo as never).execute(scope);

        expect(result).toEqual({readingCount: 2, roomCount: 2});
        expect(repo.findActiveByCycleAndType).toHaveBeenCalledWith('ws-1', 'WATER', 10, 2026);
    });
});
