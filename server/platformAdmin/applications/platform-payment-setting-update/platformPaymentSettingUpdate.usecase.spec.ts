import {describe, it, expect, vi} from 'vitest';
import {PlatformPaymentSettingUpdateUseCase} from './platformPaymentSettingUpdate.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

// APP-01 — docs/feature/launch/phase1-sales-launch.md § 2 (Rule D)
const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()}) as unknown as WinstonLogger;
const ACCOUNT_NUMBER = '999-8-77777-6';
const PROMPT_PAY = '0899999999';
const command = {accountName: 'บริษัท ตัวอย่าง', bankName: 'ธนาคารตัวอย่าง', accountNumber: ACCOUNT_NUMBER, promptPayId: PROMPT_PAY, lineOaUrl: '', sellerBrandName: '', sellerLegalName: '', sellerAddress: '', sellerEmail: '', sellerLineId: '', actorId: 'admin-1'};

const everythingLogged = (logger: WinstonLogger) => JSON.stringify([
    vi.mocked(logger.info).mock.calls, vi.mocked(logger.error).mock.calls,
    vi.mocked(logger.warn).mock.calls, vi.mocked(logger.debug).mock.calls,
]);

describe('PlatformPaymentSettingUpdateUseCase', () => {
    it('writes one audit row naming the changed fields', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValue({changedFields: ['accountNumber', 'promptPayId']})};

        await new PlatformPaymentSettingUpdateUseCase(orchestrator as never, logger).handle(command, 'trace-1', {actorId: 'admin-1'});

        expect(logger.info).toHaveBeenCalledTimes(1);
        expect(vi.mocked(logger.info).mock.calls[0][1]).toMatchObject({
            action: 'PlatformPaymentSettingUpdate',
            after: {changedFields: ['accountNumber', 'promptPayId']},
        });
    });

    it('Rule D: audit log of an update never contains accountNumber or promptPayId', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValue({changedFields: ['accountNumber', 'promptPayId']})};

        await new PlatformPaymentSettingUpdateUseCase(orchestrator as never, logger).handle(command, 'trace-1', {actorId: 'admin-1'});

        expect(everythingLogged(logger)).not.toContain(ACCOUNT_NUMBER);
        expect(everythingLogged(logger)).not.toContain(PROMPT_PAY);
    });

    it('Rule D: a failed update logs no account number or PromptPay either, and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValue(new Error('boom'))};

        await expect(new PlatformPaymentSettingUpdateUseCase(orchestrator as never, logger).handle(command)).rejects.toThrow('boom');

        expect(logger.error).toHaveBeenCalled();
        expect(everythingLogged(logger)).not.toContain(ACCOUNT_NUMBER);
        expect(everythingLogged(logger)).not.toContain(PROMPT_PAY);
    });
});
