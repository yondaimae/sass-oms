import {describe, it, expect, vi} from 'vitest';
import {ProductionSummaryReadUseCase} from './productionSummaryRead.usecase';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});

describe('ProductionSummaryReadUseCase — B5', () => {
    it('Rule H: read สำเร็จ → debug (ไม่ลง AuditLog) · ไม่ log ผลสรุป (ชื่อแป้ง/ไส้)', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValueOnce({date: '2026-12-24', days: [{groups: [{productName: 'แป้งลับเฉพาะ'}]}], week: {totalBalls: 1}})};
        const result = await new ProductionSummaryReadUseCase(orchestrator as never, logger as never).handle({workSpaceId: 'ws-1', date: '2026-12-24'}, 'trace-1');
        expect(result.week.totalBalls).toBe(1);
        expect(logger.info).not.toHaveBeenCalled();
        expect(JSON.stringify(logger.debug.mock.calls)).not.toContain('แป้งลับเฉพาะ');
    });

    it('failure → AuditLog + re-throw', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValueOnce(new Error('db error'))};
        await expect(new ProductionSummaryReadUseCase(orchestrator as never, logger as never).handle({workSpaceId: 'ws-1'}, 't')).rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
