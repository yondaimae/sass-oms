import {describe, it, expect, vi} from 'vitest';
import {ProductionRangeReadUseCase} from './productionRangeRead.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('ProductionRangeReadUseCase — B8', () => {
    it('R6: read สำเร็จ → debug (ไม่ลง AuditLog) · log แค่คำสั่ง ไม่ log ผลลัพธ์ (ชื่อแป้ง/ไส้)', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({from: '2026-12-24', to: '2026-12-26', orderCount: 1, totalBalls: 3,
            groups: [{productName: 'แป้งลับเฉพาะ'}], fillings: [{name: 'ไส้ลับเฉพาะ', ballCount: 3}]})};
        const result = await new ProductionRangeReadUseCase(orchestrator as never, logger as never)
            .handle({workSpaceId: 'ws-1', from: '2026-12-24', to: '2026-12-26'}, 'trace-1');
        expect(result.totalBalls).toBe(3);
        expect(logger.info).not.toHaveBeenCalled();
        const logged = JSON.stringify(logger.debug.mock.calls);
        expect(logged).toContain('2026-12-24');
        expect(logged).not.toContain('แป้งลับเฉพาะ');
        expect(logged).not.toContain('ไส้ลับเฉพาะ');
    });

    it('failure → AuditLog + re-throw', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new ProductionRangeReadUseCase(orchestrator as never, logger as never)
            .handle({workSpaceId: 'ws-1', from: '2026-12-24', to: '2026-12-26'}, 't')).rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
