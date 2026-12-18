import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomDeleteUseCase} from './roomDelete.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

describe('RoomDeleteUseCase', () => {
    let useCase: RoomDeleteUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new RoomDeleteUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the given id and workSpaceId', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        await useCase.handle('room-1', 'ws-1');
        expect(mockOrchestrator.execute).toHaveBeenCalledWith('room-1', 'ws-1');
    });

    it('logs audit success (info) when deletion succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        await useCase.handle('room-1', 'ws-1');
        expect(mockLogger.info).toHaveBeenCalled();
    });

    it('re-throws the error from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('Failed to delete room'));
        await expect(useCase.handle('room-1', 'ws-1')).rejects.toThrow('Failed to delete room');
    });

    it('logs the error when deletion fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('Failed to delete room'));
        await useCase.handle('room-1', 'ws-1').catch(() => {});
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
