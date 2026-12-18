import {describe, it, expect, vi} from 'vitest';
import {ResetPasswordUseCase} from './resetPassword.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('ResetPasswordUseCase', () => {
    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('invalid token'));
        const useCase = new ResetPasswordUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({token: 'tok_abc', newPassword: 'newPassword1', confirmPassword: 'newPassword1'}))
            .rejects.toThrow('invalid token');
    });

    it('does not include newPassword/confirmPassword/token in the audit input', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        const useCase = new ResetPasswordUseCase(mockOrchestrator as any, mockLogger);
        const infoSpy = vi.spyOn(mockLogger, 'info');
        await useCase.handle({token: 'tok_abc', newPassword: 'newPassword1', confirmPassword: 'newPassword1'});

        const loggedPayloads = infoSpy.mock.calls.map(call => JSON.stringify(call));
        expect(loggedPayloads.some(payload => payload.includes('newPassword1'))).toBe(false);
        expect(loggedPayloads.some(payload => payload.includes('tok_abc'))).toBe(false);
    });
});
