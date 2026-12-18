import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingCycleAuditReportOrchestrator} from './billingCycleAuditReport.orchestrator';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {IBillingCycleEventRepository} from '@/server/billing/domain/repositories/billingCycleEvent.repository';
import {BillingCycleEntity} from '@/server/billing/domain/entities/billingCycle.entity';
import {BillingCycleAuditReportCommand} from '@/server/billing/applications/dto/billingCycleAuditReport.dto';

const makeBillingCycleRepo = (): IBillingCycleRepository => ({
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

const makeEventRepo = (): IBillingCycleEventRepository => ({
    listByCycle: vi.fn(),
});

const BASE_COMMAND: BillingCycleAuditReportCommand = {workSpaceId: 'ws-1', month: 7, year: 2026};

const makeCycleEntity = () =>
    BillingCycleEntity.create({
        id: 'cycle-1',
        workSpaceId: 'ws-1',
        startDate: new Date('2026-07-01'),
        endDate: new Date('2026-07-31'),
        dueDate: new Date('2026-08-05'),
        cycleMonth: 7,
        cycleYear: 2026,
        status: 'PUBLISHED',
        totalAmount: 10000,
        invoices: [],
    });

describe('BillingCycleAuditReportOrchestrator', () => {
    let cycleRepo: IBillingCycleRepository;
    let eventRepo: IBillingCycleEventRepository;
    let orchestrator: BillingCycleAuditReportOrchestrator;

    beforeEach(() => {
        cycleRepo = makeBillingCycleRepo();
        eventRepo = makeEventRepo();
        orchestrator = new BillingCycleAuditReportOrchestrator(cycleRepo, eventRepo);
    });

    it('returns {cycle: null, events: []} when no cycle exists for the month, without calling listByCycle', async () => {
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(null);

        const result = await orchestrator.execute(BASE_COMMAND);

        expect(result).toEqual({cycle: null, events: []});
        expect(eventRepo.listByCycle).not.toHaveBeenCalled();
    });

    it('resolves the cycle via findByMonth then fetches events by cycle.id', async () => {
        const cycle = makeCycleEntity();
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(cycle);
        vi.mocked(eventRepo.listByCycle).mockResolvedValueOnce([]);

        await orchestrator.execute(BASE_COMMAND);

        expect(cycleRepo.findByMonth).toHaveBeenCalledWith('ws-1', 7, 2026);
        expect(eventRepo.listByCycle).toHaveBeenCalledWith('cycle-1', 'ws-1');
    });

    it('returns the cycle JSON and events from the repositories', async () => {
        const cycle = makeCycleEntity();
        const events = [{
            id: 'evt-1',
            action: 'PUBLISH',
            billingCycleId: 'cycle-1',
            invoiceId: null,
            roomNumber: null,
            actorId: 'actor-1',
            actorName: 'Aum Kiantong',
            metadata: null,
            createdAt: new Date('2026-07-05'),
        }];
        vi.mocked(cycleRepo.findByMonth).mockResolvedValueOnce(cycle);
        vi.mocked(eventRepo.listByCycle).mockResolvedValueOnce(events);

        const result = await orchestrator.execute(BASE_COMMAND);

        expect(result.cycle?.id).toBe('cycle-1');
        expect(result.events).toBe(events);
    });
});
