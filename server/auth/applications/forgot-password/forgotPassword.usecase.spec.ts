import {describe, it, expect, vi} from 'vitest';
import {ForgotPasswordUseCase} from './forgotPassword.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('ForgotPasswordUseCase', () => {
    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('rate limited'));
        const useCase = new ForgotPasswordUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({email: 'user@example.com'}))
            .rejects.toThrow('rate limited');
    });

    it('resolves without error when the orchestrator succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        const useCase = new ForgotPasswordUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({email: 'user@example.com'})).resolves.toBeUndefined();
    });
});
