import {describe, it, expect, vi, beforeEach} from 'vitest';
import {StorageUploadUseCase} from './storageUpload.usecase';
import {StorageUploadError} from '@/server/storage/domain/errors/storage.error';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {
    file: new File(['content'], 'photo.png', {type: 'image/png'}),
    bucket: 'uploads',
    folder: 'rooms',
};

describe('StorageUploadUseCase', () => {
    let useCase: StorageUploadUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new StorageUploadUseCase(mockOrchestrator as any, mockLogger);
    });

    it('returns the orchestrator result on success', async () => {
        const uploaded = {path: 'rooms/photo.png', publicUrl: 'https://x/rooms/photo.png', bucket: 'uploads'};
        mockOrchestrator.execute.mockResolvedValueOnce(uploaded);
        const result = await useCase.handle(command);
        expect(result).toEqual(uploaded);
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({path: 'p', publicUrl: 'u', bucket: 'uploads'});
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    it('logs audit success (info) when upload succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({path: 'p', publicUrl: 'u', bucket: 'uploads'});
        await useCase.handle(command);
        expect(mockLogger.info).toHaveBeenCalled();
    });

    it('re-throws StorageUploadError from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new StorageUploadError());
        await expect(useCase.handle(command)).rejects.toBeInstanceOf(StorageUploadError);
    });

    it('logs the error when upload fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new StorageUploadError());
        await useCase.handle(command).catch(() => {});
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
