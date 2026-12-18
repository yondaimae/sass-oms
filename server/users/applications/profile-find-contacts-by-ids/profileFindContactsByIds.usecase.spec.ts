import {describe, it, expect, vi, beforeEach} from 'vitest';
import {ProfileFindContactsByIdsUseCase} from './profileFindContactsByIds.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
// read สำเร็จ log ที่ debug (ไม่ลง AuditLog) — PII/URL ต้องไม่หลุดใน debug log ด้วย (docs/fix/architecture/phase1-boundary-rules-and-tooling.md)
const debug = vi.fn();
const mockLogger = {info, debug, error: vi.fn(), warn: vi.fn()} as unknown as WinstonLogger;

describe('ProfileFindContactsByIdsUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('returns the contacts but audits only the count — never names or email addresses', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce([{id: 'p-1', name: 'สมชาย ใจดี', email: 'secret@example.com'}]);
        const useCase = new ProfileFindContactsByIdsUseCase(mockOrchestrator as any, mockLogger);

        const result = await useCase.handle({ids: ['p-1']}, 'trace-1', {actorId: 'admin-1', ip: '1.1.1.1', userAgent: 'ua'});

        expect(result).toEqual([{id: 'p-1', name: 'สมชาย ใจดี', email: 'secret@example.com'}]);
        expect(debug.mock.calls[0][1]).toMatchObject({action: 'ProfileFindContactsByIds', result: {count: 1}});
        expect(info).not.toHaveBeenCalled();
        expect(JSON.stringify(debug.mock.calls)).not.toContain('secret@example.com');
        expect(JSON.stringify(debug.mock.calls)).not.toContain('สมชาย');
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('db error'));
        const useCase = new ProfileFindContactsByIdsUseCase(mockOrchestrator as any, mockLogger);
        await expect(useCase.handle({ids: ['p-1']})).rejects.toThrow('db error');
    });
});
