import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MeterReadingFindByCycleOrchestrator} from './meterReadingFindByCycle.orchestrator';
import {IMeterRecordRepository} from '@/server/meter/domain/repositories/meterRecord.repository';

const makeRepo = (): IMeterRecordRepository => ({
    create: vi.fn(),
    createManyMeterRecord: vi.fn(),
    list: vi.fn(),
    findExistByCycle: vi.fn(),
    findActiveByCycle: vi.fn(),
    deactivateByIds: vi.fn(),
    findLatestActiveCycle: vi.fn(),
    findActiveByCycleAndType: vi.fn(),
    findByCycle: vi.fn(),
    findLiveById: vi.fn(),
    reviseCorrection: vi.fn(),
    createForInvoice: vi.fn(),
    findChainNeighbours: vi.fn(),
});

describe('MeterReadingFindByCycleOrchestrator', () => {
    let repo: IMeterRecordRepository;
    let orchestrator: MeterReadingFindByCycleOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new MeterReadingFindByCycleOrchestrator(repo);
    });

    it('delegates to repository.findByCycle with the same arguments', async () => {
        vi.mocked(repo.findByCycle).mockResolvedValueOnce([]);
        await orchestrator.execute('ws-1', ['room-1', 'room-2'], 7, 2026);
        expect(repo.findByCycle).toHaveBeenCalledWith('ws-1', ['room-1', 'room-2'], 7, 2026);
    });

    it('returns whatever the repository returns', async () => {
        const readings = [{roomId: 'room-1', type: 'ELECTRIC' as const, prevReading: 10, currReading: 20, unitPrice: 5, cycleMonth: 7, cycleYear: 2026, reason: '', referenceId: null}];
        vi.mocked(repo.findByCycle).mockResolvedValueOnce(readings);
        const result = await orchestrator.execute('ws-1', ['room-1'], 7, 2026);
        expect(result).toBe(readings);
    });
});
