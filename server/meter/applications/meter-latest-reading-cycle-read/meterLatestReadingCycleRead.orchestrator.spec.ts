import {describe, it, expect, vi} from 'vitest';
import {MeterLatestReadingCycleReadOrchestrator} from './meterLatestReadingCycleRead.orchestrator';

// D1 — "เดือนนี้" ของการเปลี่ยนอัตรา = เดือนล่าสุดที่มีเลขมิเตอร์ (docs/fix/billing/rate-change-flow.md Rule C)
describe('MeterLatestReadingCycleReadOrchestrator', () => {
    it('Rule C: returns the latest month that has readings of the type', async () => {
        const repo = {findLatestActiveCycle: vi.fn().mockResolvedValue({cycleMonth: 10, cycleYear: 2026})};

        const result = await new MeterLatestReadingCycleReadOrchestrator(repo as never).execute({workSpaceId: 'ws-1', type: 'WATER'});

        expect(result).toEqual({cycleMonth: 10, cycleYear: 2026});
        expect(repo.findLatestActiveCycle).toHaveBeenCalledWith('ws-1', 'WATER');
    });

    it('Rule C: returns null when the type has no readings yet', async () => {
        const repo = {findLatestActiveCycle: vi.fn().mockResolvedValue(null)};

        expect(await new MeterLatestReadingCycleReadOrchestrator(repo as never).execute({workSpaceId: 'ws-1', type: 'WATER'})).toBeNull();
    });
});
