import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProfileFindRecipientUseCase} from './profileFindRecipient.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
// read สำเร็จ log ที่ debug (ไม่ลง AuditLog) — PII/URL ต้องไม่หลุดใน debug log ด้วย (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
const debug = vi.fn();
const mockLogger = {info, debug, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('ProfileFindRecipientUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the recipient but keeps the email address and name out of the audit log', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce({name: 'สมชาย ใจดี', email: 'secret@example.com'});
        const useCase = new ProfileFindRecipientUseCase(mockOrchestrator as any, mockLogger);

        const result = await useCase.handle({profileId: 'p-1'}, 'trace-1', {actorId: 'admin-1', ip: '1.1.1.1', userAgent: 'ua'});

        expect(result).toEqual({name: 'สมชาย ใจดี', email: 'secret@example.com'});
        expect(debug.mock.calls[0][1]).toMatchObject({action: 'ProfileFindRecipient', input: {profileId: 'p-1'}, result: {found: true}});
        expect(info).not.toHaveBeenCalled();
        expect(JSON.stringify(debug.mock.calls)).not.toContain('secret@example.com');
        expect(JSON.stringify(debug.mock.calls)).not.toContain('สมชาย');
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new ProfileFindRecipientUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({profileId: 'p-1'})).rejects.toThrow('db error');
    });
});
