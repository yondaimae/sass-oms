import {describe, it, expect, vi} from 'vitest';
import {AccountDeleteUseCase} from './accountDelete.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('AccountDeleteUseCase', () => {
    it('resolves on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        const useCase = new AccountDeleteUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({id: 'user-1'})).resolves.toBeUndefined();
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('supabase down'));
        const useCase = new AccountDeleteUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({id: 'user-1'})).rejects.toThrow('supabase down');
    });
});
