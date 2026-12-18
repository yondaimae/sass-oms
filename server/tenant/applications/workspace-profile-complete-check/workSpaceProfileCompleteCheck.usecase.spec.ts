import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceProfileCompleteCheckUseCase} from './workSpaceProfileCompleteCheck.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('WorkSpaceProfileCompleteCheckUseCase', () => {
    it('returns the orchestrator result on success', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(true);
        const useCase = new WorkSpaceProfileCompleteCheckUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle('ws-1');
        expect(result).toBe(true);
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new WorkSpaceProfileCompleteCheckUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle('ws-1')).rejects.toThrow('db error');
    });
});
