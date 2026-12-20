import {describe, it, expect, vi} from 'vitest';
import {OrderCreateUseCase} from './orderCreate.usecase';
import {content, order} from '@/server/order/testing/orderTesting.mock';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const everyLogged = (logger: ReturnType<typeof makeLogger>) => JSON.stringify([...logger.info.mock.calls, ...logger.error.mock.calls,
    ...logger.warn.mock.calls, ...logger.debug.mock.calls]);

describe('OrderCreateUseCase', () => {
    it('Rule H: log ไม่มีชื่อลูกค้า/หมายเหตุ — สำเร็จลง AuditLog พร้อม id', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce(order({customerName: 'คุณแอนลับ'}))};
        await new OrderCreateUseCase(orchestrator as never, logger as never)
            .handle(content({customerName: 'คุณแอนลับ', note: 'โทร 0812345678'}) as never, 'trace-1');
        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({traceId: 'trace-1', entityId: 'o-1'}));
        expect(everyLogged(logger)).not.toContain('คุณแอนลับ');
        expect(everyLogged(logger)).not.toContain('0812345678');
    });

    it('Rule H: ล้มเหลว → AuditLog + throw ต่อ และไม่มีชื่อลูกค้าใน log', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new OrderCreateUseCase(orchestrator as never, logger as never)
            .handle(content({customerName: 'คุณแอนลับ'}) as never, 'trace-1')).rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
        expect(everyLogged(logger)).not.toContain('คุณแอนลับ');
    });
});
