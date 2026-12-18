import {describe, it, expect, vi} from 'vitest';
import {PaymentSetupSkipUseCase} from './paymentSetupSkip.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()}) as unknown as WinstonLogger;

describe('PaymentSetupSkipUseCase', () => {
    it('writes one audit row on success', async () => {
        const logger = makeLogger();
        const useCase = new PaymentSetupSkipUseCase({execute: vi.fn().mockResolvedValue(undefined)} as never, logger);

        await useCase.handle({workSpaceId: 'ws-1', actorId: 'actor-1'}, 'trace-1', {actorId: 'actor-1'});

        expect(logger.info).toHaveBeenCalledTimes(1);
        expect(vi.mocked(logger.info).mock.calls[0][1]).toMatchObject({
            action: 'PaymentSetupSkip', entityType: 'PaymentSetupSetting', entityId: 'ws-1', traceId: 'trace-1',
        });
    });

    it('re-throws the orchestrator error after logging it', async () => {
        const logger = makeLogger();
        const useCase = new PaymentSetupSkipUseCase({execute: vi.fn().mockRejectedValue(new Error('boom'))} as never, logger);

        await expect(useCase.handle({workSpaceId: 'ws-1'})).rejects.toThrow('boom');
        expect(logger.error).toHaveBeenCalled();
    });
});
