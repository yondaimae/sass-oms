import {describe, it, expect, vi} from 'vitest';
import {PackingListReadUseCase} from './packingListRead.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('PackingListReadUseCase — B6', () => {
    it('Rule H: read สำเร็จ → debug (ไม่ลง AuditLog) · ไม่ log ชื่อลูกค้า/หมายเหตุ', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({orders: [{customerName: 'คุณลับ', note: 'ซอยลับ'}], today: '2026-12-23'})};
        await new PackingListReadUseCase(orchestrator as never, logger as never).handle({workSpaceId: 'ws-1'}, 'trace-1');
        expect(logger.info).not.toHaveBeenCalled();
        expect(JSON.stringify(logger.debug.mock.calls)).not.toContain('คุณลับ');
        expect(JSON.stringify(logger.debug.mock.calls)).not.toContain('ซอยลับ');
    });

    it('failure → AuditLog + re-throw', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new PackingListReadUseCase(orchestrator as never, logger as never).handle({workSpaceId: 'ws-1'}, 't')).rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
