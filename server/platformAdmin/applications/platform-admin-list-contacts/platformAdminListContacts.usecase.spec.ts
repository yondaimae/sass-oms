import {describe, it, expect, vi, beforeEach} from 'vitest';
import {PlatformAdminListContactsUseCase} from './platformAdminListContacts.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
// read สำเร็จ log ที่ debug (ไม่ลง AuditLog) — PII/URL ต้องไม่หลุดใน debug log ด้วย (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
const debug = vi.fn();
const mockLogger = {info, debug, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('PlatformAdminListContactsUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the contacts but audits only the count, never the email addresses', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([{name: 'A B', email: 'secret@x.com'}]);
        const useCase = new PlatformAdminListContactsUseCase(mockOrchestrator as any, mockLogger);

        const result = await useCase.handle('trace-1', {actorId: 'owner-1', ip: '1.1.1.1', userAgent: 'ua'});

        expect(result).toEqual([{name: 'A B', email: 'secret@x.com'}]);
        expect(debug.mock.calls[0][1]).toMatchObject({action: 'PlatformAdminListContacts', result: {count: 1}});
        expect(info).not.toHaveBeenCalled();
        expect(JSON.stringify(debug.mock.calls)).not.toContain('secret@x.com');
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new PlatformAdminListContactsUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle()).rejects.toThrow('db error');
    });
});
