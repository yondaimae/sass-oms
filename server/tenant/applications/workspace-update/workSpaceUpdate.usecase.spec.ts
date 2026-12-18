import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceUpdateUseCase} from './workSpaceUpdate.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('WorkSpaceUpdateUseCase', () => {
    it('delegates to the orchestrator on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        const useCase = new WorkSpaceUpdateUseCase(mockOrchestrator as any, mockLogger);
        await useCase.handle({id: 'ws-2', name: 'Renamed', workSpaceId: 'ws-1'});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith({id: 'ws-2', name: 'Renamed', workSpaceId: 'ws-1'});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new WorkSpaceUpdateUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({id: 'ws-2', name: 'Renamed', workSpaceId: 'ws-1'})).rejects.toThrow('db error');
    });
});
