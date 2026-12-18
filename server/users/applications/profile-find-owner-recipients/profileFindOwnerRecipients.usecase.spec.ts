import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProfileFindOwnerRecipientsUseCase} from './profileFindOwnerRecipients.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const debug = vi.fn();
const mockLogger = {info, debug, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('ProfileFindOwnerRecipientsUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the owners but logs only how many were found (read → debug, no PII)', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([{name: 'สมชาย ใจดี', email: 'secret@example.com'}]);
        const useCase = new ProfileFindOwnerRecipientsUseCase(mockOrchestrator as any, mockLogger);
        const result = await useCase.handle({tenantId: 'tenant-1'}, 'trace-1', {actorId: undefined, ip: 'system', userAgent: 'cron'});
        expect(result).toEqual([{name: 'สมชาย ใจดี', email: 'secret@example.com'}]);
        expect(mockOrchestrator.execute).toHaveBeenCalledWith('tenant-1');
        expect(debug.mock.calls[0][1]).toMatchObject({action: 'ProfileFindOwnerRecipients', input: {tenantId: 'tenant-1'}, result: {count: 1}});
        expect(info).not.toHaveBeenCalled();
        expect(JSON.stringify(debug.mock.calls)).not.toContain('secret@example.com');
        expect(JSON.stringify(debug.mock.calls)).not.toContain('สมชาย');
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new ProfileFindOwnerRecipientsUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({tenantId: 'tenant-1'})).rejects.toThrow('db error');
    });
});
