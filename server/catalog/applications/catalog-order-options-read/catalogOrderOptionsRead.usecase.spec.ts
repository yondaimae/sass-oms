import {describe, it, expect, vi} from 'vitest';
import {CatalogOrderOptionsReadUseCase} from './catalogOrderOptionsRead.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('CatalogOrderOptionsReadUseCase', () => {
    it('read success → debug only (no AuditLog)', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({products: [], packTypes: [], presets: []})};
        await new CatalogOrderOptionsReadUseCase(orchestrator as never, logger as never).handle({workSpaceId: 'ws-1'}, 'trace-1');
        expect(logger.info).not.toHaveBeenCalled();
    });

    it('failure → AuditLog + re-throw', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new CatalogOrderOptionsReadUseCase(orchestrator as never, logger as never).handle({workSpaceId: 'ws-1'}, 't'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
