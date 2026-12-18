import {describe, it, expect, vi} from 'vitest';
import {UtilitySettingUpdateUseCase} from './utilitySettingUpdate.usecase';
import {IUnitOfWorkFactory} from '@/server/share/domain/unitOfWork/unit-of-work.factory.interface';

const makeLogger = () => ({info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()});
const tx = {tx: true};
const makeUnitOfWorkFactory = (): IUnitOfWorkFactory => ({
    create: vi.fn().mockReturnValue({runInTransaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx))}),
});
const command = {id: 'us-1', type: 'WATER' as const, unitPrice: 7, isActive: true, effectiveFrom: 'NEXT_MONTH' as const};

// docs/fix/billing/rate-change-flow.md — อัตรากับเลขมิเตอร์ต้องเปลี่ยนใน transaction เดียว
describe('UtilitySettingUpdateUseCase', () => {
    it('runs the orchestrator inside one transaction with the session workspace and actor', async () => {
        const orchestrator = {execute: vi.fn().mockResolvedValue({id: 'us-1', previousUnitPrice: 8, effectiveFromCycle: 202611, repricedCount: 0})};
        const factory = vi.fn().mockReturnValue(orchestrator);

        await new UtilitySettingUpdateUseCase(makeUnitOfWorkFactory(), factory, makeLogger() as never)
            .handle(command, 'ws-1', 'owner-1', 'trace-1');

        expect(factory).toHaveBeenCalledWith(tx);
        expect(orchestrator.execute).toHaveBeenCalledWith(command, 'ws-1', 'owner-1');
    });

    it('Rule D: writes an AuditLog entry with the old price, the new price and the start month', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockResolvedValue({id: 'us-1', previousUnitPrice: 8, effectiveFromCycle: 202611, repricedCount: 0})};

        await new UtilitySettingUpdateUseCase(makeUnitOfWorkFactory(), () => orchestrator as never, logger as never)
            .handle(command, 'ws-1', 'owner-1', 'trace-1', {ip: '1.1.1.1', userAgent: 'ua', actorId: 'owner-1'});

        expect(logger.info).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
            traceId: 'trace-1',
            entityId: 'us-1',
            before: {unitPrice: 8},
            after: expect.objectContaining({unitPrice: 7, effectiveFromCycle: 202611, effectiveFrom: 'NEXT_MONTH'}),
        }));
    });

    it('writes a failure to AuditLog and re-throws', async () => {
        const logger = makeLogger();
        const orchestrator = {execute: vi.fn().mockRejectedValue(new Error('db error'))};

        await expect(new UtilitySettingUpdateUseCase(makeUnitOfWorkFactory(), () => orchestrator as never, logger as never)
            .handle(command, 'ws-1', 'owner-1', 'trace-1')).rejects.toThrow('db error');
        expect(logger.info).toHaveBeenCalled();
    });
});
