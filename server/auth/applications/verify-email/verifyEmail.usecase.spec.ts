import {describe, it, expect, vi, beforeEach} from 'vitest';
import {VerifyEmailUseCase} from './verifyEmail.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

describe('VerifyEmailUseCase', () => {
    let useCase: VerifyEmailUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new VerifyEmailUseCase(mockOrchestrator as any, mockLogger);
    });

    it('returns true when the orchestrator verifies the email successfully', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('user-1');
        const result = await useCase.handle('token-hash', 'trace-1');
        expect(result).toBe(true);
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('user-1');
        await useCase.handle('token-hash', 'trace-1');
        expect(mockOrchestrator.execute).toHaveBeenCalledWith('token-hash');
    });

    it('logs audit success (info) when verification succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('user-1');
        await useCase.handle('token-hash', 'trace-1');
        expect(mockLogger.info).toHaveBeenCalled();
    });

    it('re-throws the error from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('User not found'));
        await expect(useCase.handle('token-hash', 'trace-1')).rejects.toThrow('User not found');
    });

    it('logs the error when verification fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('User not found'));
        await useCase.handle('token-hash', 'trace-1').catch(() => {});
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
