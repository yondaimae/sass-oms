import {describe, it, expect, vi} from 'vitest';
import {UserRemoveUseCase} from './userRemove.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

const command = {membershipId: 'm1', workSpaceId: 'ws-1', actorProfileId: 'actor-1'};

describe('UserRemoveUseCase', () => {
    it('resolves on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        const useCase = new UserRemoveUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle(command)).resolves.toBeUndefined();
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('cannot remove self'));
        const useCase = new UserRemoveUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle(command)).rejects.toThrow('cannot remove self');
    });
});
