import {describe, it, expect, vi} from 'vitest';
import {OrderPageReadUseCase} from './orderPageRead.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('OrderPageReadUseCase', () => {
    it('Rule H: read สำเร็จ → debug (ไม่ลง AuditLog) และไม่ log รายการออเดอร์ (มีชื่อลูกค้า)', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({orders: [{customerName: 'คุณแอนลับ'}], options: {}, today: '2026-12-20'})};
        await new OrderPageReadUseCase(orchestrator as never, logger as never).handle({workSpaceId: 'ws-1', status: 'PENDING'}, 'trace-1');
        expect(logger.info).not.toHaveBeenCalled();
        expect(JSON.stringify(logger.debug.mock.calls)).not.toContain('คุณแอนลับ');
    });

    it('failure → AuditLog + re-throw', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new OrderPageReadUseCase(orchestrator as never, logger as never).handle({workSpaceId: 'ws-1', status: 'PENDING'}, 't'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
