import {describe, it, expect, vi} from 'vitest';
import {OrderUpdateUseCase} from './orderUpdate.usecase';
import {content, order} from '@/server/order/testing/orderTesting.mock';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('OrderUpdateUseCase', () => {
    it('Rule H: log ไม่มีชื่อลูกค้า (สำเร็จ + ล้มเหลว)', async () => {
        const logger = makeLogger();
        const ok = {execute: vi.fn().mockResolvedValueOnce(order({customerName: 'คุณแอนลับ'}))};
        await new OrderUpdateUseCase(ok as never, logger as never).handle({...content({customerName: 'คุณแอนลับ'}), id: 'o-1'} as never, 't');
        const fail = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new OrderUpdateUseCase(fail as never, logger as never).handle({...content({customerName: 'คุณแอนลับ'}), id: 'o-1'} as never, 't'))
            .rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({entityId: 'o-1'}));
        expect(JSON.stringify([...logger.info.mock.calls, ...logger.error.mock.calls])).not.toContain('คุณแอนลับ');
    });
});
