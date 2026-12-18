import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PlatformAdminStatusUseCase} from './platformAdminStatus.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const error = vi.fn();
const mockLogger = {info, error, warn: vi.fn()} as unknown as WinstonLogger;

describe('PlatformAdminStatusUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the status without writing any log for the normal false case (runs on every home-page visit)', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(false);
        const useCase = new PlatformAdminStatusUseCase(mockOrchestrator as any, mockLogger);
        expect(await useCase.handle('owner-1', 'trace-1')).toBe(false);
        expect(info).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
    });

    it('logs and re-throws when the lookup itself fails', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db down'));
        const useCase = new PlatformAdminStatusUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle('owner-1')).rejects.toThrow('db down');
        expect(error).toHaveBeenCalled();
    });
});
