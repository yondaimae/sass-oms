import {describe, it, expect, vi} from 'vitest';
import {AccountInviteEmailUseCase} from './accountInviteEmail.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('AccountInviteEmailUseCase', () => {
    it('resolves on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        const useCase = new AccountInviteEmailUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({userId: 'user-1', email: 'new@example.com'})).resolves.toBeUndefined();
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('smtp down'));
        const useCase = new AccountInviteEmailUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({userId: 'user-1', email: 'new@example.com'})).rejects.toThrow('smtp down');
    });
});
