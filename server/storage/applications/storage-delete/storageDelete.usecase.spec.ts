import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StorageDeleteUseCase} from './storageDelete.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {path: 'rooms/photo.png', bucket: 'uploads'};

describe('StorageDeleteUseCase', () => {
    let useCase: StorageDeleteUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new StorageDeleteUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    it('logs audit success (info) when deletion succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        await useCase.handle(command);
        expect(mockLogger.info).toHaveBeenCalled();
    });

    it('re-throws the error from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('not found'));
        await expect(useCase.handle(command)).rejects.toThrow('not found');
    });

    it('logs the error when deletion fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('not found'));
        await useCase.handle(command).catch(() => {});
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
