import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomFindOccupiedUseCase} from './roomFindOccupied.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {ids: ['room-1'], workSpaceId: 'ws-1'};

describe('RoomFindOccupiedUseCase', () => {
    let useCase: RoomFindOccupiedUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new RoomFindOccupiedUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with ids and workSpaceId', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([]);
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command.ids, command.workSpaceId);
    });

    it('returns the orchestrator result', async () => {
        const rooms = [{name: 'A101'}];
        mockOrchestrator.execute.mockResolvedValueOnce(rooms);
        const result = await useCase.handle(command);
        expect(result).toBe(rooms);
    });

    // read สำเร็จ → debug ไม่ลง AuditLog (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
    it('logs success at debug level only (no AuditLog row) when the call succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([]);
        await useCase.handle(command, 'trace-1', {ip: '127.0.0.1', userAgent: 'jest'});
        expect(mockLogger.debug).toHaveBeenCalledOnce();
        expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('re-throws and logs when the orchestrator fails', async () => {
        const error = new Error('db down');
        mockOrchestrator.execute.mockRejectedValueOnce(error);
        await expect(useCase.handle(command)).rejects.toBe(error);
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
