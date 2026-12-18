import {describe, it, expect, vi} from 'vitest';
import {InvoicePublishUseCase} from './invoicePublish.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('InvoicePublishUseCase', () => {
    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new InvoicePublishUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle('inv-1', 'ws-1', 'actor-1'))
            .rejects.toThrow('db error');
    });
});
