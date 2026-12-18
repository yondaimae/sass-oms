import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanPurchaseReviewListOrchestrator} from './tenantPlanPurchaseReviewList.orchestrator';
import {ITenantRepository, PlanPurchaseRecord} from '@/server/tenant/domain/repositories/tenant.repository';
import {IStorageRepository} from '@/server/tenant/domain/contracts/storage.repository';
import {IProfileContactRepository} from '@/server/tenant/domain/contracts/profileContact.repository';

const makeRepo = (): ITenantRepository => ({
    create: vi.fn(), updatePlan: vi.fn(), findFeatureLimitContextByWorkSpaceId: vi.fn(), findPlanById: vi.fn(),
    createPlanOrder: vi.fn(), hasOpenPlanPurchase: vi.fn(), findPlanPurchaseById: vi.fn(),
    listPlanPurchases: vi.fn(), approvePlanPurchase: vi.fn(), rejectPlanPurchase: vi.fn(),
    findLatestPlanPurchaseByWorkSpaceId: vi.fn(), listPurchasablePlans: vi.fn(), findSummaryByWorkSpaceId: vi.fn(),
    findAllowedFeatureKeysByWorkSpaceId: vi.fn(),
    findPlanPurchaseByWorkSpaceId: vi.fn(), cancelPlanPurchase: vi.fn(), attachPlanPurchaseSlip: vi.fn(), isPlanPurchaseSlipReferenced: vi.fn(),
    findReferencedPlanPurchaseSlips: vi.fn(), findPlanPurchasesBySlipSha256: vi.fn().mockResolvedValue([]), findPlanLimitsForTenant: vi.fn(), countTenantsOnPlan: vi.fn(), findPlanPurchaseSlipByWorkSpaceId: vi.fn(), listPlanPurchaseHistoryByWorkSpaceId: vi.fn(),
});

const makeStorage = (): IStorageRepository => ({
    delete: vi.fn(), createSignedUrl: vi.fn(), createSignedUrls: vi.fn(),
    findUploadedObject: vi.fn(), claimUpload: vi.fn(), listUnclaimedUploads: vi.fn(), purgeUnclaimedUploads: vi.fn(),
});
const makeProfiles = (): IProfileContactRepository => ({findContactsByIds: vi.fn().mockResolvedValue([])});

const makeRecord = (overrides: Partial<PlanPurchaseRecord> = {}): PlanPurchaseRecord => ({
    id: 'purchase-1', tenantId: 'tenant-1', tenantName: 'Default', workSpaceId: 'ws-1',
    workSpaceNames: ['อาคาร A'], planId: 'Basic', planName: 'Basic', amount: 100, billingPeriodDays: 30,
    status: 'PENDING', slipPath: 'plan-purchases/ws-1/a.png', slipBucket: 'platFormSlip', slipSha256: null, note: null,
    submitterProfileId: 'owner-1', createdAt: new Date('2026-09-24T00:00:00.000Z'), reviewedAt: null, rejectReason: null,
    orderNo: 'PO000001', listPrice: null, expiresAt: null, slipSubmittedAt: null,
    kind: 'NEW', creditAmount: 0, fromPlanId: null, fromPlanName: null, fromPeriodEnd: null,
    workSpaceName: null, periodStart: null, periodEnd: null,
    ...overrides,
});

describe('TenantPlanPurchaseReviewListOrchestrator', () => {
    let repo: ITenantRepository;
    let storage: IStorageRepository;
    let profiles: IProfileContactRepository;
    let orchestrator: TenantPlanPurchaseReviewListOrchestrator;

    beforeEach(() => {
        repo = makeRepo();
        storage = makeStorage();
        profiles = makeProfiles();
        orchestrator = new TenantPlanPurchaseReviewListOrchestrator(repo, storage, profiles);
    });

    it('lists the requested status page and returns tenant + workspace context for each row', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [makeRecord()], total: 1});
        vi.mocked(storage.createSignedUrls).mockResolvedValueOnce([{path: 'plan-purchases/ws-1/a.png', signedUrl: 'https://signed/a'}]);

        const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

        expect(repo.listPlanPurchases).toHaveBeenCalledWith({status: 'PENDING', skip: 0, take: 20});
        expect(result.total).toBe(1);
        expect(result.items[0]).toMatchObject({
            id: 'purchase-1', tenantId: 'tenant-1', tenantName: 'Default', workSpaceId: 'ws-1',
            workSpaceNames: ['อาคาร A'], slipSignedUrl: 'https://signed/a',
        });
    });

    it('Rule H: signs only the slip paths of the returned rows, using each row\'s own bucket (old rows live in slips)', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({
            items: [
                makeRecord({id: 'new-1', slipPath: 'plan-purchases/ws-1/new.png', slipBucket: 'platFormSlip'}),
                makeRecord({id: 'old-1', slipPath: 'plan-purchases/ws-2/old.png', slipBucket: 'slips'}),
            ],
            total: 2,
        });
        vi.mocked(storage.createSignedUrls).mockImplementation(async (paths) => paths.map((path) => ({path, signedUrl: `https://signed/${path}`})));

        const result = await orchestrator.execute({status: 'APPROVED', skip: 0, take: 20});

        expect(storage.createSignedUrls).toHaveBeenCalledTimes(2);
        expect(storage.createSignedUrls).toHaveBeenCalledWith(['plan-purchases/ws-1/new.png'], 'platFormSlip', 3600);
        expect(storage.createSignedUrls).toHaveBeenCalledWith(['plan-purchases/ws-2/old.png'], 'slips', 3600);
        expect(result.items.map((i) => i.slipSignedUrl)).toEqual([
            'https://signed/plan-purchases/ws-1/new.png',
            'https://signed/plan-purchases/ws-2/old.png',
        ]);
    });

    it('signs with one batch call per bucket instead of one call per row', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({
            items: [
                makeRecord({id: 'a', slipPath: 'p/1.png'}),
                makeRecord({id: 'b', slipPath: 'p/2.png'}),
                makeRecord({id: 'c', slipPath: 'p/3.png'}),
            ],
            total: 3,
        });
        vi.mocked(storage.createSignedUrls).mockImplementation(async (paths) => paths.map((path) => ({path, signedUrl: `https://signed/${path}`})));

        await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

        expect(storage.createSignedUrls).toHaveBeenCalledTimes(1);
        expect(storage.createSignedUrl).not.toHaveBeenCalled();
    });

    it('keeps the row (slipSignedUrl null) when a single slip cannot be signed', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [makeRecord()], total: 1});
        vi.mocked(storage.createSignedUrls).mockResolvedValueOnce([{path: 'plan-purchases/ws-1/a.png', signedUrl: null}]);
        const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});
        expect(result.items[0].slipSignedUrl).toBeNull();
    });

    it('does not call storage at all for an empty page', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [], total: 0});
        const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});
        expect(result).toEqual({items: [], total: 0});
        expect(storage.createSignedUrls).not.toHaveBeenCalled();
    });

    it('Rule S: attaches the submitter name + email (the tenant name is a useless "Default" placeholder) to each row', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({
            items: [makeRecord({id: 'a', submitterProfileId: 'owner-1'}), makeRecord({id: 'b', submitterProfileId: 'owner-2'})],
            total: 2,
        });
        vi.mocked(storage.createSignedUrls).mockResolvedValue([]);
        vi.mocked(profiles.findContactsByIds).mockResolvedValueOnce([
            {id: 'owner-1', name: 'สมชาย ใจดี', email: 'somchai@example.com'},
            {id: 'owner-2', name: 'สมหญิง รักดี', email: 'somying@example.com'},
        ]);

        const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

        expect(result.items.map((i) => i.submitter)).toEqual([
            {name: 'สมชาย ใจดี', email: 'somchai@example.com'},
            {name: 'สมหญิง รักดี', email: 'somying@example.com'},
        ]);
    });

    it('Rule S: looks the submitters up in ONE batch with unique ids, not one call per row', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({
            items: [makeRecord({id: 'a', submitterProfileId: 'owner-1'}), makeRecord({id: 'b', submitterProfileId: 'owner-1'}), makeRecord({id: 'c', submitterProfileId: 'owner-2'})],
            total: 3,
        });
        vi.mocked(storage.createSignedUrls).mockResolvedValue([]);

        await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

        expect(profiles.findContactsByIds).toHaveBeenCalledTimes(1);
        expect(profiles.findContactsByIds).toHaveBeenCalledWith(['owner-1', 'owner-2']);
    });

    it('Rule S: a submitter whose profile is gone shows as null instead of breaking the row', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [makeRecord()], total: 1});
        vi.mocked(storage.createSignedUrls).mockResolvedValue([]);
        vi.mocked(profiles.findContactsByIds).mockResolvedValueOnce([]);
        const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});
        expect(result.items[0].submitter).toBeNull();
    });

    it('Rule S: the list still loads (submitter null) when the contact lookup fails — it is enrichment, not the point of the page', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [makeRecord()], total: 1});
        vi.mocked(storage.createSignedUrls).mockResolvedValue([]);
        vi.mocked(profiles.findContactsByIds).mockRejectedValueOnce(new Error('users down'));

        const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

        expect(result.items).toHaveLength(1);
        expect(result.items[0].submitter).toBeNull();
    });

    it('does not look anything up for an empty page', async () => {
        vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [], total: 0});
        await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});
        expect(profiles.findContactsByIds).not.toHaveBeenCalled();
    });

    // A5 — สลิปเดียวกัน (SHA-256 ตรงกัน) ถูกแนบกับใบอื่น ไม่ว่า tenant ไหน สถานะไหน (docs/fix/security/slip-upload-abuse.md)
    describe('duplicate slip warning (A5)', () => {
        const H1 = '1'.repeat(64);
        const H2 = '2'.repeat(64);

        it('Rule K: flags a slip whose hash is also attached to other orders, naming those orders but not itself', async () => {
            vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [
                makeRecord({id: 'p-1', orderNo: 'PO000010', slipSha256: H1}),
                makeRecord({id: 'p-2', orderNo: 'PO000011', slipSha256: H2}),
            ], total: 2});
            vi.mocked(storage.createSignedUrls).mockResolvedValueOnce([]);
            vi.mocked(repo.findPlanPurchasesBySlipSha256).mockResolvedValueOnce([
                {id: 'p-1', orderNo: 'PO000010', slipSha256: H1},
                {id: 'old-9', orderNo: 'PO000003', slipSha256: H1},
                {id: 'p-2', orderNo: 'PO000011', slipSha256: H2},
            ]);

            const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

            expect(repo.findPlanPurchasesBySlipSha256).toHaveBeenCalledWith([H1, H2]);
            expect(result.items[0].duplicateSlipOrderNos).toEqual(['PO000003']);
            expect(result.items[1].duplicateSlipOrderNos).toEqual([]);
        });

        it('looks up each distinct hash once per page', async () => {
            vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [
                makeRecord({id: 'p-1', slipSha256: H1}), makeRecord({id: 'p-2', slipSha256: H1}),
            ], total: 2});
            vi.mocked(storage.createSignedUrls).mockResolvedValueOnce([]);

            await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

            expect(repo.findPlanPurchasesBySlipSha256).toHaveBeenCalledTimes(1);
            expect(repo.findPlanPurchasesBySlipSha256).toHaveBeenCalledWith([H1]);
        });

        it('two orders on the same page with the same slip flag each other', async () => {
            vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [
                makeRecord({id: 'p-1', orderNo: 'PO000010', slipSha256: H1}), makeRecord({id: 'p-2', orderNo: 'PO000011', slipSha256: H1}),
            ], total: 2});
            vi.mocked(storage.createSignedUrls).mockResolvedValueOnce([]);
            vi.mocked(repo.findPlanPurchasesBySlipSha256).mockResolvedValueOnce([
                {id: 'p-1', orderNo: 'PO000010', slipSha256: H1}, {id: 'p-2', orderNo: 'PO000011', slipSha256: H1},
            ]);

            const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

            expect(result.items.map((item) => item.duplicateSlipOrderNos)).toEqual([['PO000011'], ['PO000010']]);
        });

        it('rows without a recorded hash (older orders) need no lookup and show no warning', async () => {
            vi.mocked(repo.listPlanPurchases).mockResolvedValueOnce({items: [makeRecord({slipSha256: null})], total: 1});
            vi.mocked(storage.createSignedUrls).mockResolvedValueOnce([]);

            const result = await orchestrator.execute({status: 'PENDING', skip: 0, take: 20});

            expect(repo.findPlanPurchasesBySlipSha256).not.toHaveBeenCalled();
            expect(result.items[0].duplicateSlipOrderNos).toEqual([]);
        });
    });
});
