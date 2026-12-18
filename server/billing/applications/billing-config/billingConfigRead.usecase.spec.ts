import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingConfigReadUseCase} from './billingConfigRead.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

describe('BillingConfigReadUseCase', () => {
    let useCase: BillingConfigReadUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new BillingConfigReadUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the workSpaceId', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({cutOffDay: 5});
        await useCase.handle('ws-1');
        expect(mockOrchestrator.execute).toHaveBeenCalledWith('ws-1');
    });

    it('returns the orchestrator result', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({cutOffDay: 5});
        const result = await useCase.handle('ws-1');
        expect(result).toEqual({cutOffDay: 5});
    });

    // read สำเร็จ → debug ไม่ลง AuditLog (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
    it('logs success at debug level only (no AuditLog row) when the read succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({cutOffDay: 5});
        await useCase.handle('ws-1', 'trace-1', {ip: '127.0.0.1', userAgent: 'jest'});
        expect(mockLogger.debug).toHaveBeenCalledOnce();
        expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('re-throws and logs when the config does not exist', async () => {
        const error = new Error('Billing config does not exist');
        mockOrchestrator.execute.mockRejectedValueOnce(error);
        await expect(useCase.handle('ws-1')).rejects.toBe(error);
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
