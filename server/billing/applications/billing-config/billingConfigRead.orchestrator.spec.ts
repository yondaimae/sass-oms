import {describe, it, expect, vi, beforeEach} from 'vitest';
import {BillingConfigReadOrchestrator} from './billingConfigRead.orchestrator';
import {IBillingConfigRepository} from '@/server/billing/domain/repositories/billingConfig.repository';

const makeConfigRepo = (): IBillingConfigRepository => ({
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findByWorkSpaceId: vi.fn(),
    findWorkSpaceExist: vi.fn(),
});

describe('BillingConfigReadOrchestrator', () => {
    let configRepo: IBillingConfigRepository;
    let orchestrator: BillingConfigReadOrchestrator;

    beforeEach(() => {
        configRepo = makeConfigRepo();
        orchestrator = new BillingConfigReadOrchestrator(configRepo);
    });

    it('passes through invoiceOrientation from the repository unchanged', async () => {
        vi.mocked(configRepo.findByWorkSpaceId).mockResolvedValueOnce({cutOffDay: 25, invoiceOrientation: 'LANDSCAPE'});

        const result = await orchestrator.execute('ws-1');

        expect(result).toEqual({cutOffDay: 25, invoiceOrientation: 'LANDSCAPE'});
    });

});
