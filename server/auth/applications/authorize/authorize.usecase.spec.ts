import {describe, it, expect, vi, beforeEach} from 'vitest';
import {AuthorizeUseCase} from './authorize.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

describe('AuthorizeUseCase', () => {
    let useCase: AuthorizeUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new AuthorizeUseCase(mockOrchestrator as any, mockLogger);
    });

    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'user-1', workSpaceId: 'ws-1'});
        const result = await useCase.handle('trace-1');
        expect(result).toEqual({id: 'user-1', workSpaceId: 'ws-1'});
    });

    it('re-throws the error from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('User not found'));
        await expect(useCase.handle('trace-1')).rejects.toThrow('User not found');
    });

    it('logs the error before re-throwing', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('boom'));
        await useCase.handle('trace-1').catch(() => {});
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });

    it('does not swallow the error (error propagates)', async () => {
        const originalError = new Error('unexpected');
        mockOrchestrator.execute.mockRejectedValueOnce(originalError);
        const caught = await useCase.handle('trace-1').catch((e) => e);
        expect(caught).toBe(originalError);
    });

    it('forwards requiredPermission through to the orchestrator', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'user-1', workSpaceId: 'ws-1'});
        await useCase.handle('trace-1', 'purchase_plan');
        expect(mockOrchestrator.execute).toHaveBeenCalledWith('purchase_plan', undefined);
    });

    it('forwards activeWorkspaceId through to the orchestrator', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'user-1', workSpaceId: 'ws-2'});
        await useCase.handle('trace-1', undefined, 'ws-2');
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(undefined, 'ws-2');
    });
});
