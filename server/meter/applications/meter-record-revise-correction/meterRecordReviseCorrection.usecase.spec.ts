import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MeterRecordReviseCorrectionUseCase} from './meterRecordReviseCorrection.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {
    previousSourceId: 'reading-1',
    newPrevReading: 10,
    newCurrReading: 25,
    actorId: 'actor-1',
    workSpaceId: 'ws-1',
};

describe('MeterRecordReviseCorrectionUseCase', () => {
    let useCase: MeterRecordReviseCorrectionUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new MeterRecordReviseCorrectionUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({sourceId: 'reading-2', amount: 75, corrections: []});
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    it('returns only sourceId and amount to billing', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({sourceId: 'reading-2', amount: 75, corrections: []});
        expect(await useCase.handle(command)).toEqual({sourceId: 'reading-2', amount: 75});
    });

    // BR-56 — docs/fix/meter/meter-reading-correction.md Rule E
    it('Rule E: logs the old and new readings and amounts, including the cascade', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({
            sourceId: 'reading-2',
            amount: 270,
            corrections: [
                {
                    meterReadingId: 'reading-2', replacedId: 'reading-1', roomId: 'room-1', type: 'WATER', cycleMonth: 6, cycleYear: 2026, cascade: false,
                    before: {prevReading: 10, currReading: 20, totalAmount: 180}, after: {prevReading: 10, currReading: 25, totalAmount: 270},
                },
                {
                    meterReadingId: 'cascade-1', replacedId: 'reading-next', roomId: 'room-1', type: 'WATER', cycleMonth: 7, cycleYear: 2026, cascade: true,
                    before: {prevReading: 20, currReading: 40, totalAmount: 360}, after: {prevReading: 25, currReading: 40, totalAmount: 270},
                },
            ],
        });

        await useCase.handle(command, 'trace-1');

        const [, payload] = vi.mocked(mockLogger.info).mock.calls[0] as [string, Record<string, unknown>];
        expect(payload).toMatchObject({
            action: 'MeterRecordReviseCorrection',
            entityId: 'reading-1',
            before: [
                {replacedId: 'reading-1', prevReading: 10, currReading: 20, totalAmount: 180, cascade: false},
                {replacedId: 'reading-next', prevReading: 20, currReading: 40, totalAmount: 360, cascade: true},
            ],
            after: [
                {meterReadingId: 'reading-2', prevReading: 10, currReading: 25, totalAmount: 270, cascade: false},
                {meterReadingId: 'cascade-1', prevReading: 25, currReading: 40, totalAmount: 270, cascade: true},
            ],
        });
    });

    it('logs audit success (info) when the revise succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({sourceId: 'reading-2', amount: 75, corrections: []});
        await useCase.handle(command, 'trace-1', {ip: '127.0.0.1', userAgent: 'jest'});
        expect(mockLogger.info).toHaveBeenCalledOnce();
    });

    it('re-throws and logs when the orchestrator fails', async () => {
        const error = new Error('meter reading not found');
        mockOrchestrator.execute.mockRejectedValueOnce(error);
        await expect(useCase.handle(command)).rejects.toBe(error);
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
