import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomCreateUseCase} from './roomCreate.usecase';
import {RoomNameExistError} from '@/server/rooms/domain/errors/rooms.error';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {name: 'A101', baseRent: 3000, workSpaceId: 'ws-1', roomTypeId: 0, status: 'VACANT' as const};

describe('RoomCreateUseCase', () => {
    let useCase: RoomCreateUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new RoomCreateUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('room-1');
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    it('logs audit success (info) when creation succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce('room-1');
        await useCase.handle(command);
        expect(mockLogger.info).toHaveBeenCalled();
    });

    it('re-throws RoomNameExistError from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new RoomNameExistError());
        await expect(useCase.handle(command)).rejects.toBeInstanceOf(RoomNameExistError);
    });

    it('logs the error when creation fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new RoomNameExistError());
        await useCase.handle(command).catch(() => {});
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
