import {describe, it, expect, vi} from 'vitest';
import {AccountCreateUseCase} from './accountCreate.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('AccountCreateUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'user-1'});
        const useCase = new AccountCreateUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({email: 'new@example.com'});
        expect(result).toEqual({id: 'user-1'});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('supabase down'));
        const useCase = new AccountCreateUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({email: 'new@example.com'})).rejects.toThrow('supabase down');
    });
});
