import {describe, it, expect, vi} from 'vitest';
import {UserListUseCase} from './userList.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('UserListUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([]);
        const useCase = new UserListUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({workSpaceId: 'ws-1'});
        expect(result).toEqual([]);
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new UserListUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({workSpaceId: 'ws-1'})).rejects.toThrow('db error');
    });
});
