import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingConfigCreateOrchestrator} from './billingConfigCreate.orchestrator';
import {IBillingConfigRepository} from '@/server/billing/domain/repositories/billingConfig.repository';
import {BillingConfigEntity} from '@/server/billing/domain/entities/billingConfig.entity';
import {BillingConfigExistError} from '@/server/billing/domain/errors/billingConfig.errors';

const makeRepo = (): IBillingConfigRepository => ({
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findByWorkSpaceId: vi.fn(),
    findWorkSpaceExist: vi.fn(),
});

// docs/business-rules.md ข้อ C1 — วันตัดรอบตั้งได้ครั้งเดียวต่อหอ
describe('BillingConfigCreateOrchestrator', () => {
    let repo: IBillingConfigRepository;
    let orchestrator: BillingConfigCreateOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        orchestrator = new BillingConfigCreateOrchestrator(repo);
    });

    it('Rule C1: refuses a second cutoff-day config for the same dorm and writes nothing', async () => {
        vi.mocked(repo.findWorkSpaceExist).mockResolvedValueOnce(true);

        await expect(orchestrator.execute({workSpaceId: 'ws-1', cutoffDay: 25}))
            .rejects.toBeInstanceOf(BillingConfigExistError);
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('Rule C1: creates the config for a dorm that has none, scoped to that dorm', async () => {
        vi.mocked(repo.findWorkSpaceExist).mockResolvedValueOnce(false);
        vi.mocked(repo.create).mockImplementationOnce(async (entity) => entity);

        const result = await orchestrator.execute({workSpaceId: 'ws-1', cutoffDay: 28});

        expect(repo.findWorkSpaceExist).toHaveBeenCalledWith('ws-1');
        expect(result).toBeInstanceOf(BillingConfigEntity);
        expect(vi.mocked(repo.create).mock.calls[0][0].toJSON()).toMatchObject({workSpaceId: 'ws-1', cutoffDay: 28});
    });
});
