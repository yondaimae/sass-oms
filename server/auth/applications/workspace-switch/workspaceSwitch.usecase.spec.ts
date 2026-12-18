import {describe, it, expect, vi} from 'vitest';
import {WorkspaceSwitchUseCase} from './workspaceSwitch.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('WorkspaceSwitchUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({workspaceId: 'ws-2'});
        const useCase = new WorkspaceSwitchUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({profileId: 'profile-1', workspaceId: 'ws-2'});
        expect(result).toEqual({workspaceId: 'ws-2'});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('not a member'));
        const useCase = new WorkspaceSwitchUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({profileId: 'profile-1', workspaceId: 'ws-2'})).rejects.toThrow('not a member');
    });
});
