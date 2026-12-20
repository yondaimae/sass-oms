import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StorageCreateSignedUrlsUseCase} from './storageCreateSignedUrls.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {paths: ['slips/a.png', 'slips/b.png'], bucket: 'platFormSlip', expiresIn: 3600};

describe('StorageCreateSignedUrlsUseCase', () => {
    let useCase: StorageCreateSignedUrlsUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new StorageCreateSignedUrlsUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with paths/bucket/expiresIn', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([]);
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command.paths, command.bucket, command.expiresIn);
    });

    it('returns the orchestrator result', async () => {
        const results = [{path: 'slips/a.png', signedUrl: 'https://signed.example/a'}];
        mockOrchestrator.execute.mockResolvedValueOnce(results);
        const result = await useCase.handle(command);
        expect(result).toBe(results);
    });

    it('logs audit success (info) when the call succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([]);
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
