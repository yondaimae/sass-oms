import {describe, it, expect, vi} from 'vitest';
import {UtilityRateChangePreviewReadOrchestrator} from './utilityRateChangePreviewRead.orchestrator';
import {IMeterRateChangeRepository} from '@/server/billing/domain/contracts/meterRateChange.repository';

const makeMeter = (latest: { cycleMonth: number; cycleYear: number } | null): IMeterRateChangeRepository => ({
    findLatestReadingCycle: vi.fn().mockResolvedValue(latest),
    countRepriceable: vi.fn().mockResolvedValue({readingCount: 4, roomCount: 2}),
    repriceReadings: vi.fn(),
});
const makeInvoices = () => ({findPublishedRoomIds: vi.fn().mockResolvedValue(['room-9'])});

// ข้อมูลของ dialog "อัตราใหม่นี้เริ่มใช้เดือนไหน?" — docs/fix/billing/rate-change-flow.md Rule C
describe('UtilityRateChangePreviewReadOrchestrator', () => {
    it('Rule C: needs no month when the type has no readings yet', async () => {
        const meter = makeMeter(null);

        const result = await new UtilityRateChangePreviewReadOrchestrator(makeInvoices(), meter)
            .execute({workSpaceId: 'ws-1', type: 'WATER', unitPrice: 7});

        expect(result).toBeNull();
        expect(meter.countRepriceable).not.toHaveBeenCalled();
    });

    it('Rule C: uses the latest month that has readings, not the calendar month', async () => {
        const meter = makeMeter({cycleMonth: 8, cycleYear: 2026});

        const result = await new UtilityRateChangePreviewReadOrchestrator(makeInvoices(), meter)
            .execute({workSpaceId: 'ws-1', type: 'WATER', unitPrice: 7});

        expect(result).toEqual({cycleMonth: 8, cycleYear: 2026, repriceCount: 4, roomCount: 2});
    });

    it('Rule A: counts only readings in rooms without a published or paid bill, at the new price', async () => {
        const meter = makeMeter({cycleMonth: 10, cycleYear: 2026});
        const invoices = makeInvoices();

        await new UtilityRateChangePreviewReadOrchestrator(invoices, meter).execute({workSpaceId: 'ws-1', type: 'WATER', unitPrice: 7});

        expect(invoices.findPublishedRoomIds).toHaveBeenCalledWith('ws-1', 10, 2026);
        expect(meter.countRepriceable).toHaveBeenCalledWith({
            workSpaceId: 'ws-1', type: 'WATER', cycleMonth: 10, cycleYear: 2026, newPrice: 7, excludeRoomIds: ['room-9'],
        });
    });
});
