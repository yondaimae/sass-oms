import {describe, it, expect, vi} from 'vitest';
import {MembershipAssignOwnerUseCase} from './membershipAssignOwner.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('MembershipAssignOwnerUseCase', () => {
    it('delegates to the orchestrator on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        const useCase = new MembershipAssignOwnerUseCase(mockOrchestrator as any, mockLogger);
        await useCase.handle({profileId: 'p1', workspaceId: 'ws-1', tenantId: 'tenant-1'});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith({profileId: 'p1', workspaceId: 'ws-1', tenantId: 'tenant-1'});
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new MembershipAssignOwnerUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({profileId: 'p1', workspaceId: 'ws-1', tenantId: 'tenant-1'})).rejects.toThrow('db error');
    });
});
