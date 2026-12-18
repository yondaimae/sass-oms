import {describe, it, expect, vi, beforeEach} from 'vitest';
import {DashboardAttentionReadUseCase} from './dashboardAttentionRead.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

describe('DashboardAttentionReadUseCase', () => {
    let useCase: DashboardAttentionReadUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new DashboardAttentionReadUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the workspace id and returns its result', async () => {
        const items = [{type: 'DRAFT_INVOICES', count: 1}];
        mockOrchestrator.execute.mockResolvedValueOnce(items);

        const result = await useCase.handle('ws-1');

        expect(mockOrchestrator.execute).toHaveBeenCalledWith('ws-1');
        expect(result).toBe(items);
    });

    it('re-throws and logs when the orchestrator fails', async () => {
        const error = new Error('db down');
        mockOrchestrator.execute.mockRejectedValueOnce(error);

        await expect(useCase.handle('ws-1', 'trace-1', {ip: '127.0.0.1', userAgent: 'vitest'})).rejects.toBe(error);
        expect(mockLogger.error).toHaveBeenCalled();
    });
});
