import {describe, it, expect, vi} from 'vitest';
import {WorkSpaceDeleteUseCase} from './workSpaceDelete.usecase';
import {WinstonLogger} from '@/server/logger/infrastructure/winston/winston.logger';

const mockLogger = {info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn()} as unknown as WinstonLogger;

// unit of work จำลอง — เรียก callback ด้วย tx และส่ง error ต่อ (ของจริง rollback ทั้ง transaction)
const makeUnitOfWork = () => {
    const tx = {tag: 'tx'};
    const runInTransaction = vi.fn(async (fn: (client: unknown) => Promise<unknown>) => fn(tx));
    return {tx, runInTransaction, factory: {create: () => ({runInTransaction})}};
};

// phase 2 — การลบ workspace + cascade membership ต้องอยู่ใน transaction เดียว
// ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
describe('WorkSpaceDeleteUseCase', () => {
    it('Rule C: runs the delete inside one transaction, building the orchestrator from that transaction', async () => {
        const {tx, runInTransaction, factory} = makeUnitOfWork();
        const execute = vi.fn().mockResolvedValue(undefined);
        const orchestratorFactory = vi.fn(() => ({execute}));

        await new WorkSpaceDeleteUseCase(factory as never, orchestratorFactory as never, mockLogger)
            .handle({id: 'ws-2', workSpaceId: 'ws-1'});

        expect(runInTransaction).toHaveBeenCalledTimes(1);
        expect(orchestratorFactory).toHaveBeenCalledWith(tx);
        expect(execute).toHaveBeenCalledWith({id: 'ws-2', workSpaceId: 'ws-1'});
    });

    it('re-throws an error from inside the transaction', async () => {
        const {factory} = makeUnitOfWork();
        const orchestratorFactory = vi.fn(() => ({execute: vi.fn().mockRejectedValue(new Error('db error'))}));

        await expect(new WorkSpaceDeleteUseCase(factory as never, orchestratorFactory as never, mockLogger)
            .handle({id: 'ws-2', workSpaceId: 'ws-1'})).rejects.toThrow('db error');
    });
});
