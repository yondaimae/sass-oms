import {describe, it, expect, vi} from 'vitest';
import {UtilityRateChangePreviewReadUseCase} from './utilityRateChangePreviewRead.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('UtilityRateChangePreviewReadUseCase', () => {
    it('logs success at debug level only (no AuditLog row)', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({ok: true})};
        await new UtilityRateChangePreviewReadUseCase(orchestrator as never, logger as never).handle({} as never, 'trace-1');
        expect(logger.debug).toHaveBeenCalledOnce();
        expect(logger.info).not.toHaveBeenCalled();
    });

    it('writes a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new UtilityRateChangePreviewReadUseCase(orchestrator as never, logger as never).handle({} as never, 'trace-1'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
