import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StorageCreateSignedUrlUseCase} from './storageCreateSignedUrl.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {path: 'slips/a.png', bucket: 'platFormSlip', expiresIn: 3600};

describe('StorageCreateSignedUrlUseCase', () => {
    let useCase: StorageCreateSignedUrlUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new StorageCreateSignedUrlUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with path/bucket/expiresIn', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('https://signed.example/x');
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command.path, command.bucket, command.expiresIn);
    });

    it('returns the orchestrator result', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('https://signed.example/x');
        const result = await useCase.handle(command);
        expect(result).toBe('https://signed.example/x');
    });

    it('logs audit success (info) when the call succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('https://signed.example/x');
        await useCase.handle(command, 'trace-1', {ip: '127.0.0.1', userAgent: 'jest'});
        expect(mockLogger.info).toHaveBeenCalledOnce();
    });

    it('re-throws and logs when the orchestrator fails', async () => {
        const error = new Error('storage down');
        mockOrchestrator.execute.mockRejectedValueOnce(error);
        await expect(useCase.handle(command)).rejects.toBe(error);
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
