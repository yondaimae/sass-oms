import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RoomListUseCase} from './roomList.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
} as unknown as WinstonLogger;

const command = {skip: 0, take: 50, filter: {workSpaceId: 'ws-1'}};

describe('RoomListUseCase', () => {
    let useCase: RoomListUseCase;

    beforeEach(() => {
        vi.clearAllMocks();
        useCase = new RoomListUseCase(mockOrchestrator as any, mockLogger);
    });

    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({data: [], total: 0});
        const result = await useCase.handle(command);
        expect(result).toEqual({data: [], total: 0});
    });

    it('calls orchestrator.execute with the command', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({data: [], total: 0});
        await useCase.handle(command);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith(command);
    });

    // read สำเร็จ → debug ไม่ลง AuditLog (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
    it('logs success at debug level only (no AuditLog row) when listing succeeds', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({data: [], total: 0});
        await useCase.handle(command);
        expect(mockLogger.debug).toHaveBeenCalledOnce();
        expect(mockLogger.info).not.toHaveBeenCalled();
    });

    it('re-throws the error from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        await expect(useCase.handle(command)).rejects.toThrow('db error');
    });

    it('logs the error when listing fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        await useCase.handle(command).catch(() => {});
        expect(mockLogger.error).toHaveBeenCalledOnce();
    });
});
