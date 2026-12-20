import {describe, it, expect, vi} from 'vitest';
import {ProductAttributeUpdateUseCase} from './productAttributeUpdate.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('ProductAttributeUpdateUseCase', () => {
    it('writes an AuditLog entry on success', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({id: 'x-1', toJSON: () => ({id: 'x-1'})})};
        const result = await new ProductAttributeUpdateUseCase(orchestrator as never, logger as never).handle({} as never, 'trace-1');
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1'}));
        expect(result).toEqual({id: 'x-1'}); // คืน object ธรรมดา (ส่งข้าม server action ได้) ไม่ใช่ entity
    });

    it('writes a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new ProductAttributeUpdateUseCase(orchestrator as never, logger as never).handle({} as never, 'trace-1'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
