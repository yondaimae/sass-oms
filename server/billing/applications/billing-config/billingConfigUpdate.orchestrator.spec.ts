import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {BillingConfigUpdateOrchestrator} from './billingConfigUpdate.orchestrator';
import {IBillingConfigRepository} from '@/server/billing/domain/repositories/billingConfig.repository';
import {IBillingCycleRepository} from '@/server/billing/domain/repositories/billingCycle.repository';
import {BillingConfigEntity} from '@/server/billing/domain/entities/billingConfig.entity';
import {BillingConfigCutoffDayLockedError} from '@/server/billing/domain/errors/billingConfig.errors';
import {BillingConfigCommand} from '@/server/billing/applications/dto/billingConfig.dto';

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

const COMMAND: BillingConfigCommand = {
    id: 'config-1',
    workSpaceId: 'ws-1',
    cutoffDay: 28,
};

describe('BillingConfigUpdateOrchestrator', () => {
    let configRepo: IBillingConfigRepository;
    let cycleRepo: IBillingCycleRepository;
    let orchestrator: BillingConfigUpdateOrchestrator;

    beforeEach(() => {
        configRepo = makeConfigRepo();
        cycleRepo = makeCycleRepo();
        orchestrator = new BillingConfigUpdateOrchestrator(configRepo, cycleRepo);
    });

    it('updates cutoffDay when no billing cycle has ever been generated', async () => {
        vi.mocked(configRepo.findByWorkSpaceId).mockResolvedValueOnce({cutOffDay: 25, invoiceOrientation: 'PORTRAIT'});
        vi.mocked(cycleRepo.existsAnyBillingCycle).mockResolvedValueOnce(false);
        const updated = BillingConfigEntity.create(COMMAND);
        vi.mocked(configRepo.update).mockResolvedValueOnce(updated);

        const result = await orchestrator.execute(COMMAND);

        expect(result).toBe(updated);
        expect(configRepo.update).toHaveBeenCalled();
    });

    it('throws BillingConfigCutoffDayLockedError when changing cutoffDay after a billing cycle already exists (any status, not just PAID)', async () => {
        vi.mocked(configRepo.findByWorkSpaceId).mockResolvedValueOnce({cutOffDay: 25, invoiceOrientation: 'PORTRAIT'});
        vi.mocked(cycleRepo.existsAnyBillingCycle).mockResolvedValueOnce(true);

        await expect(orchestrator.execute(COMMAND)).rejects.toBeInstanceOf(BillingConfigCutoffDayLockedError);
        expect(configRepo.update).not.toHaveBeenCalled();
    });

    it('does not check the lock (and allows the save) when cutoffDay is unchanged, even if a billing cycle exists', async () => {
        vi.mocked(configRepo.findByWorkSpaceId).mockResolvedValueOnce({cutOffDay: 28, invoiceOrientation: 'PORTRAIT'});
        const updated = BillingConfigEntity.create(COMMAND);
        vi.mocked(configRepo.update).mockResolvedValueOnce(updated);

        const result = await orchestrator.execute(COMMAND);

        expect(result).toBe(updated);
        expect(cycleRepo.existsAnyBillingCycle).not.toHaveBeenCalled();
    });

    // Rule B — invoiceOrientation เป็น presentation setting ล้วนๆ ไม่กระทบการคำนวณช่วงบิลย้อนหลังเหมือน
    // cutoffDay จึงไม่ถูกล็อกด้วย BillingConfigCutoffDayLockedError แม้ workspace จะมี billing cycle แล้ว
    it('allows updating invoiceOrientation even when the workspace already has a billing cycle (unlike cutoffDay)', async () => {
        vi.mocked(configRepo.findByWorkSpaceId).mockResolvedValueOnce({cutOffDay: 28, invoiceOrientation: 'PORTRAIT'});
        vi.mocked(cycleRepo.existsAnyBillingCycle).mockResolvedValueOnce(true);
        const command: BillingConfigCommand = {...COMMAND, invoiceOrientation: 'LANDSCAPE'};
        const updated = BillingConfigEntity.create(command);
        vi.mocked(configRepo.update).mockResolvedValueOnce(updated);

        const result = await orchestrator.execute(command);

        expect(result).toBe(updated);
        expect(cycleRepo.existsAnyBillingCycle).not.toHaveBeenCalled();
        expect(configRepo.update).toHaveBeenCalled();
    });

    describe('NODE_ENV=development bypass', () => {
        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('allows changing cutoffDay even when a billing cycle already exists', async () => {
            vi.stubEnv('NODE_ENV', 'development');
            vi.mocked(configRepo.findByWorkSpaceId).mockResolvedValueOnce({cutOffDay: 25, invoiceOrientation: 'PORTRAIT'});
            const updated = BillingConfigEntity.create(COMMAND);
            vi.mocked(configRepo.update).mockResolvedValueOnce(updated);

            const result = await orchestrator.execute(COMMAND);

            expect(result).toBe(updated);
            expect(cycleRepo.existsAnyBillingCycle).not.toHaveBeenCalled();
        });
    });
});
