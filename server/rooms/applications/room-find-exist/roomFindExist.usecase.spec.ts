import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomFindExistUseCase} from './roomFindExist.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {ids: ['room-1', 'room-2'], workSpaceId: 'ws-1'};

describe('RoomFindExistUseCase', () => {
    let useCase: RoomFindExistUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new RoomFindExistUseCase(mockOrchestrator as any, mockLogger);
    });

    it('calls orchestrator.execute with ids and workSpaceId', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([]);
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command.ids, command.workSpaceId);
    });

    it('returns the orchestrator result', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(['room-1']);
        const result = await useCase.handle(command);
        expect(result).toEqual(['room-1']);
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
