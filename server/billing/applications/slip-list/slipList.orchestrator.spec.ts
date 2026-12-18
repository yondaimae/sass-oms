import {describe, it, expect, vi, beforeEach} from 'vitest';
import {SlipListOrchestrator} from './slipList.orchestrator';
import {ISlipRepository} from '@/server/billing/domain/repositories/slip.repository';
import {ISlipStorageRepository} from '@/server/billing/domain/contracts/slipStorage.repository';
import {IResponseSlip, RequestListSlipCommand} from '@/server/billing/applications/dto/slip.dto';

const makeSlipRepo = (): ISlipRepository => ({
    create: vi.fn(),
    findById: vi.fn(),
    list: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    findLatestByInvoiceIds: vi.fn(),
});

const makeStorageRepo = (): ISlipStorageRepository => ({
    createSignedUrl: vi.fn(),
    createSignedUrls: vi.fn(),
    delete: vi.fn(),
});

const command = {skip: 0, take: 100, filter: {workSpaceId: 'ws-1'}} as RequestListSlipCommand;

const makeSlip = (slipUrl: string): IResponseSlip => ({
    id: 'slip-1',
    invoiceId: 'inv-1',
    amount: 5000,
    paymentDate: new Date('2026-06-01'),
    slipUrl,
});

describe('SlipListOrchestrator', () => {
    let slipRepo: ISlipRepository;
    let storageRepo: ISlipStorageRepository;
    let orchestrator: SlipListOrchestrator;

    beforeEach(() => {
        slipRepo = makeSlipRepo();
        storageRepo = makeStorageRepo();
        orchestrator = new SlipListOrchestrator(slipRepo, storageRepo);
    });

    it('signs an owned slip path with the slips bucket', async () => {
        vi.mocked(slipRepo.list).mockResolvedValueOnce({total: 1, data: [makeSlip('payments/ws-1/a.jpg')]});
        vi.mocked(storageRepo.createSignedUrl).mockResolvedValueOnce('https://signed.example/a');

        const result = await orchestrator.execute(command);

        expect(storageRepo.createSignedUrl).toHaveBeenCalledWith('payments/ws-1/a.jpg', 'slips', 3600);
        expect(result.data[0].slipUrl).toBe('https://signed.example/a');
    });

    // Rule E — ไม่ sign สลิปที่ path ไม่อยู่ใน namespace ของ workspace นี้ แม้จะค้างอยู่ใน DB แล้ว
    it('does not sign a slip path outside the workspace scope', async () => {
        vi.mocked(slipRepo.list).mockResolvedValueOnce({total: 1, data: [makeSlip('payments/ws-OTHER/a.jpg')]});

        const result = await orchestrator.execute(command);

        expect(storageRepo.createSignedUrl).not.toHaveBeenCalled();
        expect(result.data[0].slipUrl).toBe('');
    });
});
