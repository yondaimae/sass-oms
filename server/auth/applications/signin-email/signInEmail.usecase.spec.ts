import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SignInEmailUseCase} from './signInEmail.usecase';
import {UnauthorizedError} from '@/server/auth/domain/errors/auth.error';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {email: 'user@example.com', password: 'password123'};

describe('SignInEmailUseCase', () => {
    let useCase: SignInEmailUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new SignInEmailUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        await useCase.handle(command, 'trace-1');
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command, {ip: undefined});
    });

    it('passes audit.ip to orchestrator.execute so the rate limiter can key on it', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        await useCase.handle(command, 'trace-1', {ip: '1.1.1.1', userAgent: 'jest'});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command, {ip: '1.1.1.1'});
    });

    it('logs an audit success entry when sign-in succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        await useCase.handle(command, 'trace-1');
        expect(mockLogger.info).toHaveBeenCalledOnce();
    });

    it('re-throws UnauthorizedError from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new UnauthorizedError());
        await expect(useCase.handle(command, 'trace-1')).rejects.toBeInstanceOf(UnauthorizedError);
    });

    it('logs audit-fail and error entries when sign-in fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new UnauthorizedError());
        await useCase.handle(command, 'trace-1').catch(() => {});
        // audit fail + error are both logged via logger.info/logger.error respectively
        expect(mockLogger.info).toHaveBeenCalledOnce();
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });

    it('does not swallow the error (error propagates)', async () => {
        const originalError = new UnauthorizedError();
        mockOrchestrator.execute.mockRejectedValueOnce(originalError);
        const caught = await useCase.handle(command, 'trace-1').catch((e) => e);
        expect(caught).toBe(originalError);
    });
});
