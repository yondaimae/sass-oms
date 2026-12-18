import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseSlipReadOrchestrator} from './tenantPlanPurchaseSlipRead.orchestrator';
import {ITenantRepository} from '@/server/tenant/domain/repositories/tenant.repository';
import {IStorageRepository} from '@/server/tenant/domain/contracts/storage.repository';
import {
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseSlipUnavailableError,
} from '@/server/tenant/domain/errors/tenant.error';

describe('TenantPlanPurchaseSlipReadOrchestrator', () => {
    let repo: ITenantRepository;
    let storage: IStorageRepository;
    let orchestrator: TenantPlanPurchaseSlipReadOrchestrator;

    beforeEach(() => {
        repo = {findPlanPurchaseSlipByWorkSpaceId: vi.fn(), findPlanPurchaseByWorkSpaceId: vi.fn()} as unknown as ITenantRepository;
        storage = {delete: vi.fn(), createSignedUrl: vi.fn(), createSignedUrls: vi.fn(), findUploadedObject: vi.fn(), claimUpload: vi.fn(), listUnclaimedUploads: vi.fn(), purgeUnclaimedUploads: vi.fn()};
        orchestrator = new TenantPlanPurchaseSlipReadOrchestrator(repo, storage);
    });

    it('Rule I: signs the slip stored on the purchase row, in that row\'s own bucket, for a short time', async () => {
        vi.mocked(repo.findPlanPurchaseSlipByWorkSpaceId).mockResolvedValueOnce({slipPath: 'legacy/old.png', slipBucket: 'slips'});
        vi.mocked(storage.createSignedUrl).mockResolvedValueOnce('https://signed/old.png');

        const result = await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(repo.findPlanPurchaseSlipByWorkSpaceId).toHaveBeenCalledWith('ws-1', 'purchase-1');
        expect(storage.createSignedUrl).toHaveBeenCalledWith('legacy/old.png', 'slips', 300);
        expect(result).toEqual({signedUrl: 'https://signed/old.png'});
    });

    it('reads only the slip location, not the full purchase record (one query instead of five)', async () => {
        vi.mocked(repo.findPlanPurchaseSlipByWorkSpaceId).mockResolvedValueOnce({slipPath: 'a.png', slipBucket: 'platFormSlip'});
        vi.mocked(storage.createSignedUrl).mockResolvedValueOnce('https://signed/a.png');

        await orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'});

        expect(repo.findPlanPurchaseByWorkSpaceId).not.toHaveBeenCalled();
    });

    it('Rule I: treats a purchase of another tenant as not found and signs nothing', async () => {
        vi.mocked(repo.findPlanPurchaseSlipByWorkSpaceId).mockResolvedValueOnce(null);

        await expect(orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'other'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
        expect(storage.createSignedUrl).not.toHaveBeenCalled();
    });

    it('Rule I: raises slip-unavailable when storage cannot sign the file', async () => {
        vi.mocked(repo.findPlanPurchaseSlipByWorkSpaceId).mockResolvedValueOnce({slipPath: 'a.png', slipBucket: 'platFormSlip'});
        vi.mocked(storage.createSignedUrl).mockRejectedValueOnce(new Error('object not found'));

        await expect(orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseSlipUnavailableError);
    });

    it('Rule I: raises slip-unavailable when storage returns an empty url', async () => {
        vi.mocked(repo.findPlanPurchaseSlipByWorkSpaceId).mockResolvedValueOnce({slipPath: 'a.png', slipBucket: 'platFormSlip'});
        vi.mocked(storage.createSignedUrl).mockResolvedValueOnce('');

        await expect(orchestrator.execute({workSpaceId: 'ws-1', purchaseId: 'purchase-1'}))
            .rejects.toBeInstanceOf(TenantPlanPurchaseSlipUnavailableError);
    });
});
