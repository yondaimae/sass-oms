import {describe, it, expect, vi} from 'vitest';
import {PlatformAdminCheckUseCase} from './platformAdminCheck.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';
import {NotPlatformAdminError} from '@/server/platformAdmin/domain/errors/platformAdmin.error';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('PlatformAdminCheckUseCase', () => {
    it('resolves when the orchestrator allows the profile', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        const useCase = new PlatformAdminCheckUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle('admin-1', 'trace-1')).resolves.toBeUndefined();
        expect(mockOrchestrator.execute).toHaveBeenCalledWith('admin-1');
    });

    it('re-throws the denial from the orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new NotPlatformAdminError());
        const useCase = new PlatformAdminCheckUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle('user-1')).rejects.toBeInstanceOf(NotPlatformAdminError);
    });
});
