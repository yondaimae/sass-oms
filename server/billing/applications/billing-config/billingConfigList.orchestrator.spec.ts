import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {BillingConfigListOrchestrator} from './billingConfigList.orchestrator';
import {IBillingConfigRepository} from '@/server/billing/domain/repositories/billingConfig.repository';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';

const makeConfigRepo = (): IBillingConfigRepository => ({
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findByWorkSpaceId: vi.fn(),
    findWorkSpaceExist: vi.fn(),
});

const makeCycleRepo = (): IBillingCycleRepository => ({
    findPreviousCycle: vi.fn(),
    findByMonth: vi.fn(),
    fetchGenerationData: vi.fn(),
    persistGeneration: vi.fn(),
    findOrCreateForMonth: vi.fn(),
    appendInvoicesToCycle: vi.fn(),
    replaceDraftInvoices: vi.fn(),
    list: vi.fn(),
    detail: vi.fn(),
    softDelete: vi.fn(),
    publish: vi.fn(),
    markAllWithStatus: vi.fn(),
    updateBillingCycle: vi.fn(),
    existsPaidCycle: vi.fn(),
    findLatestCycleMonthInPeriod: vi.fn(),
    isMonthLocked: vi.fn(),
    existsAnyBillingCycle: vi.fn(),
    findCycleStatus: vi.fn(),
    findCycleInfoByInvoiceId: vi.fn(),
});

describe('BillingConfigListOrchestrator', () => {
    let configRepo: IBillingConfigRepository;
    let cycleRepo: IBillingCycleRepository;
    let orchestrator: BillingConfigListOrchestrator;

    beforeEach(() => {
        configRepo = makeConfigRepo();
        cycleRepo = makeCycleRepo();
        orchestrator = new BillingConfigListOrchestrator(configRepo, cycleRepo);
    });

    it('marks isLocked:true when a billing cycle already exists for the workspace (any status, not just PAID)', async () => {
        vi.mocked(configRepo.list).mockResolvedValueOnce({
            data: [{id: 'config-1', workSpaceId: 'ws-1', cutoffDay: 25}],
            total: 1,
        });
        vi.mocked(cycleRepo.existsAnyBillingCycle).mockResolvedValueOnce(true);

        const result = await orchestrator.execute({skip: 0, take: 50, filter: {workSpaceId: 'ws-1'}});

        expect(result.data[0].isLocked).toBe(true);
    });

    it('marks isLocked:false when no billing cycle has ever been generated', async () => {
        vi.mocked(configRepo.list).mockResolvedValueOnce({
            data: [{id: 'config-1', workSpaceId: 'ws-1', cutoffDay: 25}],
            total: 1,
        });
        vi.mocked(cycleRepo.existsAnyBillingCycle).mockResolvedValueOnce(false);

        const result = await orchestrator.execute({skip: 0, take: 50, filter: {workSpaceId: 'ws-1'}});

        expect(result.data[0].isLocked).toBe(false);
    });

    it('passes through invoiceOrientation from the repository, defaulting to PORTRAIT when the row does not have it set', async () => {
        vi.mocked(configRepo.list).mockResolvedValueOnce({
            data: [
                {id: 'config-1', workSpaceId: 'ws-1', cutoffDay: 25, invoiceOrientation: 'LANDSCAPE'},
                {id: 'config-2', workSpaceId: 'ws-2', cutoffDay: 25},
            ],
            total: 2,
        });
        vi.mocked(cycleRepo.existsAnyBillingCycle).mockResolvedValue(false);

        const result = await orchestrator.execute({skip: 0, take: 50, filter: {workSpaceId: 'ws-1'}});

        expect(result.data[0].invoiceOrientation).toBe('LANDSCAPE');
        expect(result.data[1].invoiceOrientation).toBe('PORTRAIT');
    });

    describe('NODE_ENV=development bypass', () => {
        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('always marks isLocked:false without even checking the repository', async () => {
            vi.stubEnv('NODE_ENV', 'development');
            vi.mocked(configRepo.list).mockResolvedValueOnce({
                data: [{id: 'config-1', workSpaceId: 'ws-1', cutoffDay: 25}],
                total: 1,
            });

            const result = await orchestrator.execute({skip: 0, take: 50, filter: {workSpaceId: 'ws-1'}});

            expect(result.data[0].isLocked).toBe(false);
            expect(cycleRepo.existsAnyBillingCycle).not.toHaveBeenCalled();
        });
    });
});
