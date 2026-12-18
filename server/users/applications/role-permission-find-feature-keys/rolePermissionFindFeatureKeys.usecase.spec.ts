import {describe, it, expect, vi, beforeEach} from 'vitest';
import {RolePermissionFindFeatureKeysUseCase} from './rolePermissionFindFeatureKeys.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('RolePermissionFindFeatureKeysUseCase', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(['dashboard_management']);
        const useCase = new RolePermissionFindFeatureKeysUseCase(mockOrchestrator as any, mockLogger);

        const result = await useCase.handle({roleId: 'role-1'});

        expect(result).toEqual(['dashboard_management']);
    });

    it('does not write an audit log on success (frequent cross-domain read, not gated)', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(['dashboard_management']);
        const useCase = new RolePermissionFindFeatureKeysUseCase(mockOrchestrator as any, mockLogger);

        await useCase.handle({roleId: 'role-1'});

        expect(mockLogger.info).not.toHaveBeenCalled();
        expect(mockLogger.error).not.toHaveBeenCalled();
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new RolePermissionFindFeatureKeysUseCase(mockOrchestrator as any, mockLogger);

        await expect(useCase.handle({roleId: 'role-1'})).rejects.toThrow('db error');
    });

    it('writes an audit-fail log and an error log on failure', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new RolePermissionFindFeatureKeysUseCase(mockOrchestrator as any, mockLogger);

        await expect(useCase.handle({roleId: 'role-1'})).rejects.toThrow();

        expect(mockLogger.info).toHaveBeenCalledTimes(1);
        expect(mockLogger.error).toHaveBeenCalledTimes(1);
    });
});
