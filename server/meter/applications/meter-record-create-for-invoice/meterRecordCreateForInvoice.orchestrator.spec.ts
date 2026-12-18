import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MeterRecordCreateForInvoiceOrchestrator} from './meterRecordCreateForInvoice.orchestrator';
import {IMeterRecordRepository} from '@/server/meter/domain/repositories/meterRecord.repository';
import {IUtilitySettingRepository} from '@/server/meter/domain/contracts/utilitySetting.repository';
import {IRoomRepository} from '@/server/meter/domain/contracts/rooms.repository';
import {
    MeterRecordAlreadyExistError,
    MeterRecordRoomNotFoundError,
    MeterUtilityRateNotConfiguredError,
} from '@/server/meter/domain/errors/meter.error';

const makeRepo = (): IMeterRecordRepository => ({
    create: vi.fn(),
    createManyMeterRecord: vi.fn(),
    list: vi.fn(),
    findExistByCycle: vi.fn().mockResolvedValue(false),
    findActiveByCycle: vi.fn(),
    deactivateByIds: vi.fn(),
    findLatestActiveCycle: vi.fn(),
    findActiveByCycleAndType: vi.fn(),
    findByCycle: vi.fn(),
    findLiveById: vi.fn(),
    reviseCorrection: vi.fn(),
    createForInvoice: vi.fn().mockResolvedValue({sourceId: 'reading-1', amount: 450}),
    findChainNeighbours: vi.fn(),
});

const makeUtilitySettingRepo = (): IUtilitySettingRepository => ({
    findForCycle: vi.fn().mockResolvedValue({unitPrice: 8}),
});

const makeRoomRepo = (liveIds: string[] = ['room-1']): IRoomRepository => ({
    findExistByIds: vi.fn().mockResolvedValue(liveIds),
    findLiveIdsByWorkSpaceId: vi.fn(),
});

const command = {
    roomId: 'room-1',
    type: 'ELECTRIC' as const,
    prevReading: 100,
    currReading: 155,
    cycleMonth: 6,
    cycleYear: 2026,
    actorId: 'actor-1',
    workSpaceId: 'ws-1',
};

describe('MeterRecordCreateForInvoiceOrchestrator', () => {
    let repo: IMeterRecordRepository;
    let utilitySettingRepo: IUtilitySettingRepository;
    let roomRepo: IRoomRepository;
    let orchestrator: MeterRecordCreateForInvoiceOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        utilitySettingRepo = makeUtilitySettingRepo();
        roomRepo = makeRoomRepo();
        orchestrator = new MeterRecordCreateForInvoiceOrchestrator(repo, utilitySettingRepo, roomRepo);
    });

    // phase 4 — แทน FK MeterReading → Room ที่ถูกถอด (และเช็ค workspace ซึ่ง connect เดิมไม่เคยเช็ค)
    it('Rule D: rejects adding a reading for a room outside the workspace', async () => {
        roomRepo = makeRoomRepo([]);
        orchestrator = new MeterRecordCreateForInvoiceOrchestrator(repo, utilitySettingRepo, roomRepo);
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(MeterRecordRoomNotFoundError);
        expect(roomRepo.findExistByIds).toHaveBeenCalledWith(['room-1'], 'ws-1');
        expect(repo.createForInvoice).not.toHaveBeenCalled();
    });

    it('throws MeterRecordAlreadyExistError when an active record already exists for room+type+cycle', async () => {
        vi.mocked(repo.findExistByCycle).mockResolvedValueOnce(true);
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(MeterRecordAlreadyExistError);
    });

    it('does not call createForInvoice when an active record already exists', async () => {
        vi.mocked(repo.findExistByCycle).mockResolvedValueOnce(true);
        await expect(orchestrator.execute(command)).rejects.toThrow();
        expect(repo.createForInvoice).not.toHaveBeenCalled();
    });

    it('calls findExistByCycle with roomId, cycleMonth, cycleYear, and type from the command', async () => {
        await orchestrator.execute(command);
        expect(repo.findExistByCycle).toHaveBeenCalledWith('room-1', 6, 2026, 'ELECTRIC');
    });

    it('throws MeterUtilityRateNotConfiguredError when no utility rate is configured for the type (hard error, no silent 0 fallback)', async () => {
        vi.mocked(utilitySettingRepo.findForCycle).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(command)).rejects.toBeInstanceOf(MeterUtilityRateNotConfiguredError);
    });

    it('does not call createForInvoice when no utility rate is configured', async () => {
        vi.mocked(utilitySettingRepo.findForCycle).mockResolvedValueOnce(null);
        await expect(orchestrator.execute(command)).rejects.toThrow();
        expect(repo.createForInvoice).not.toHaveBeenCalled();
    });

    it('Rule B: reads the rate of the reading\'s own month', async () => {
        await orchestrator.execute(command);
        expect(utilitySettingRepo.findForCycle).toHaveBeenCalledWith('ws-1', 'ELECTRIC', 6, 2026);
    });

    it('calls repository.createForInvoice with the command plus unitPrice resolved from the utility setting (not user input)', async () => {
        vi.mocked(utilitySettingRepo.findForCycle).mockResolvedValueOnce({unitPrice: 8});
        await orchestrator.execute(command);
        expect(repo.createForInvoice).toHaveBeenCalledWith({...command, unitPrice: 8});
    });

    it('returns whatever repository.createForInvoice returns', async () => {
        const result = {sourceId: 'reading-1', amount: 450};
        vi.mocked(repo.createForInvoice).mockResolvedValueOnce(result);
        expect(await orchestrator.execute(command)).toBe(result);
    });
});
