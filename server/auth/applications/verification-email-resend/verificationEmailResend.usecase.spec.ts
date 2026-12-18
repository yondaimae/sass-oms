import {describe, it, expect, vi, beforeEach} from 'vitest';
import {VerificationEmailResendUseCase} from './verificationEmailResend.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

vi.mock('@/server/share/libs/crypto/logHash', () => ({hashEmailForLog: () => 'eh1:abc'}));

const mockOrchestrator = {execute: vi.fn()};
const info = vi.fn();
const mockLogger = {info, error: vi.fn(), warn: vi.fn(), debug: vi.fn()} as unknown as WinstonLogger;

describe('VerificationEmailResendUseCase', () => {
    beforeEach(() => vi.clearAllMocks());

    it('logs the request with a hashed email only', async () => {
        mockOrchestrator.execute.mockResolvedValueOnce(undefined);
        await new VerificationEmailResendUseCase(mockOrchestrator as any, mockLogger)
            .handle({email: 'secret@example.com'}, 'trace-1', {ip: '1.1.1.1', userAgent: 'ua'});
        expect(mockOrchestrator.execute).toHaveBeenCalledWith({email: 'secret@example.com'}, {ip: '1.1.1.1'});
        expect(info.mock.calls[0][1]).toMatchObject({action: 'VerificationEmailResend', entityId: 'eh1:abc'});
        expect(JSON.stringify(info.mock.calls)).not.toContain('secret@example.com');
    });

    it('re-throws error from orchestrator', async () => {
        mockOrchestrator.execute.mockRejectedValueOnce(new Error('limit'));
        await expect(new VerificationEmailResendUseCase(mockOrchestrator as any, mockLogger).handle({email: 'a@example.com'}))
            .rejects.toThrow('limit');
    });
});
