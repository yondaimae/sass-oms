import {describe, it, expect, vi, beforeEach} from 'vitest';
import {MeterReadingFindByCycleUseCase} from './meterReadingFindByCycle.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {workSpaceId: 'ws-1', roomId: ['room-1'], cycleMonth: 7, cycleYear: 2026};

describe('MeterReadingFindByCycleUseCase', () => {
    let useCase: MeterReadingFindByCycleUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new MeterReadingFindByCycleUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with roomId/cycleMonth/cycleYear', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([]);
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command.workSpaceId, command.roomId, command.cycleMonth, command.cycleYear);
    });

    it('returns the orchestrator result', async () => {
        const readings = [{roomId: 'room-1'}];
        mockOrchestrator.execute.mockResolvedValueOnce(readings);
        const result = await useCase.handle(command);
        expect(result).toBe(readings);
    });

    // read สำเร็จ → debug ไม่ลง AuditLog (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
    it('logs success at debug level only (no AuditLog row) when the call succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([]);
        await useCase.handle(command, 'trace-1', {ip: '127.0.0.1', userAgent: 'jest'});
        expect(mockLogger.debug).toHaveBeenCalledOnce();
        expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('re-throws and logs when the orchestrator fails', async () => {
        const error = new Error('db down');
        mockOrchestrator.execute.mockRejectedValueOnce(error);
        await expect(useCase.handle(command)).rejects.toBe(error);
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
