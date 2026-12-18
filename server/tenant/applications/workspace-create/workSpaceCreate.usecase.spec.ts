import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceCreateUseCase} from './workSpaceCreate.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('WorkSpaceCreateUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({id: 'ws-2'});
        const useCase = new WorkSpaceCreateUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({name: 'Second Dorm', workSpaceId: 'ws-1', actorId: 'p1'});
        expect(result).toEqual({id: 'ws-2'});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new WorkSpaceCreateUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({name: 'Second Dorm', workSpaceId: 'ws-1', actorId: 'p1'})).rejects.toThrow('db error');
    });
});
