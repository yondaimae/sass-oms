import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceListUseCase} from './workSpaceList.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('WorkSpaceListUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([{id: 'ws-1', name: 'Default', description: null, createdAt: new Date()}]);
        const useCase = new WorkSpaceListUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({workSpaceId: 'ws-1', actorProfileId: 'p-1'});
        expect(result).toHaveLength(1);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith({workSpaceId: 'ws-1', actorProfileId: 'p-1'});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new WorkSpaceListUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({workSpaceId: 'ws-1', actorProfileId: 'p-1'})).rejects.toThrow('db error');
    });
});
