import {describe, it, expect, vi} from 'vitest';
import {BillingCyclePeriodPreviewOrchestrator} from './billingCyclePeriodPreview.orchestrator';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IBillingConfigRepository} from '@/server/billing/domain/contracts/billingConfig.repository';
import {BillingPeriodCalculationService} from '@/server/billing/domain/services/billingPeriod.service';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';

const makeCycleRepo = (): IBillingCycleRepository => ({
    findPreviousCycle: vi.fn().mockResolvedValue(null),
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

const makeConfigRepo = (cutOffDay = 25): IBillingConfigRepository => ({
    findByWorkSpaceId: vi.fn().mockResolvedValue({cutOffDay}),
});

describe('BillingCyclePeriodPreviewOrchestrator', () => {
    it('computes the period from cutOffDay and no last billing cycle', async () => {
        const cycleRepo = makeCycleRepo();
        const configRepo = makeConfigRepo(25);
        const orchestrator = new BillingCyclePeriodPreviewOrchestrator(cycleRepo, configRepo, new BillingPeriodCalculationService());

        const result = await orchestrator.execute({workSpaceId: 'ws-1', cycleMonth: 7, cycleYear: 2026});

        expect(result.endDate).toEqual(new Date(Date.UTC(2026, 6, 25)));
        expect(result.startDate).toEqual(new Date(Date.UTC(2026, 5, 26)));
    });

    it('BR-60: derives startDate from the previous cycle endDate, whatever its status', async () => {
        const cycleRepo = makeCycleRepo();
        const lastCycle = BillingCycleEntity.create({
            id: 'cycle-1',
            workSpaceId: 'ws-1',
            startDate: new Date(Date.UTC(2026, 4, 26)),
            endDate: new Date(Date.UTC(2026, 5, 1)),
            dueDate: new Date(Date.UTC(2026, 5, 1)),
            cycleMonth: 6,
            cycleYear: 2026,
            status: 'DRAFT',
        });
        vi.mocked(cycleRepo.findPreviousCycle).mockResolvedValueOnce(lastCycle);
        const configRepo = makeConfigRepo(25);
        const orchestrator = new BillingCyclePeriodPreviewOrchestrator(cycleRepo, configRepo, new BillingPeriodCalculationService());

        const result = await orchestrator.execute({workSpaceId: 'ws-1', cycleMonth: 7, cycleYear: 2026});

        expect(cycleRepo.findPreviousCycle).toHaveBeenCalledWith('ws-1', 7, 2026);
        expect(result.startDate).toEqual(new Date(Date.UTC(2026, 5, 2)));
        expect(result.endDate).toEqual(new Date(Date.UTC(2026, 6, 25)));
    });

    it('BR-60: shows the existing cycle\'s dates when the month already has one (what billing will actually use)', async () => {
        const cycleRepo = makeCycleRepo();
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(BillingCycleEntity.create({
            id: 'cycle-7',
            workSpaceId: 'ws-1',
            startDate: new Date(Date.UTC(2026, 5, 20)),
            endDate: new Date(Date.UTC(2026, 6, 25)),
            dueDate: new Date(Date.UTC(2026, 6, 26)),
            cycleMonth: 7,
            cycleYear: 2026,
            status: 'PAID',
        }));
        const orchestrator = new BillingCyclePeriodPreviewOrchestrator(cycleRepo, makeConfigRepo(25), new BillingPeriodCalculationService());

        const result = await orchestrator.execute({workSpaceId: 'ws-1', cycleMonth: 7, cycleYear: 2026});

        expect(result).toEqual({startDate: new Date(Date.UTC(2026, 5, 20)), endDate: new Date(Date.UTC(2026, 6, 25))});
        expect(cycleRepo.findPreviousCycle).not.toHaveBeenCalled();
    });
});
