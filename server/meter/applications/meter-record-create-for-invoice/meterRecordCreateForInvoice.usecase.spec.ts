import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MeterRecordCreateForInvoiceUseCase} from './meterRecordCreateForInvoice.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';
import {MeterRecordAlreadyExistError} from '@/server/meter/domain/errors/meter.error';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {
    roomId: 'room-1',
    type: 'ELECTRIC' as const,
    prevReading: 100,
    currReading: 155,
    unitPrice: 8,
    cycleMonth: 6,
    cycleYear: 2026,
    actorId: 'actor-1',
    workSpaceId: 'ws-1',
};

describe('MeterRecordCreateForInvoiceUseCase', () => {
    let useCase: MeterRecordCreateForInvoiceUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new MeterRecordCreateForInvoiceUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({sourceId: 'reading-1', amount: 440});
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    it('returns the orchestrator result', async () => {
        const result = {sourceId: 'reading-1', amount: 440};
        mockOrchestrator.execute.mockResolvedValueOnce(result);
        expect(await useCase.handle(command)).toBe(result);
    });

    it('logs audit success (info) when create succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({sourceId: 'reading-1', amount: 440});
        await useCase.handle(command, 'trace-1', {ip: '127.0.0.1', userAgent: 'jest'});
        expect(mockLogger.info).toHaveBeenCalledOnce();
    });

    it('re-throws and logs (error) when the orchestrator fails (e.g. MeterRecordAlreadyExistError)', async () => {
        const error = new MeterRecordAlreadyExistError();
        mockOrchestrator.execute.mockRejectedValueOnce(error);
        await expect(useCase.handle(command)).rejects.toBe(error);
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
