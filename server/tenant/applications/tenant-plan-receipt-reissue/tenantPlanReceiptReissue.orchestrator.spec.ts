import {describe, it, expect, vi, beforeEach} from 'vitest';
import {TenantPlanReceiptReissueOrchestrator} from './tenantPlanReceiptReissue.orchestrator';
import {IPlanReceiptRepository} from '@/server/tenant/domain/repositories/planReceipt.repository';
import {makePlanReceipt} from '@/server/tenant/domain/repositories/planReceipt.fixture';
import {ITenantRepository, PlanPurchaseRecord} from '@/server/tenant/domain/repositories/tenant.repository';
import {IPlatformSellerRepository} from '@/server/tenant/domain/contracts/platformSeller.repository';
import {IProfileContactRepository} from '@/server/tenant/domain/contracts/profileContact.repository';
import {
    PlanReceiptActiveExistsError,
    PlanReceiptReissueNotAllowedError,
    SellerProfileIncompleteError,
    TenantPlanPurchaseNotFoundError,
} from '@/server/tenant/domain/errors/tenant.error';

// D4 — ออกใบเสร็จใหม่แทนใบที่ void (เลขใหม่ snapshot ใหม่ อ้างถึงใบเดิม) docs/feature/tenant/plan-purchase-receipt.md (Rule D)
const SELLER = {brandName: 'CodeNormal', legalName: 'นายทดสอบ ใจดี', address: '1 ถนน', email: 'hello@example.com', lineId: null};

const purchase = (overrides: Partial<PlanPurchaseRecord> = {}) =>
    ({id: 'purchase-1', status: 'APPROVED', submitterProfileId: 'owner-1', ...overrides}) as PlanPurchaseRecord;

describe('TenantPlanReceiptReissueOrchestrator', () => {
    let receipts: IPlanReceiptRepository;
    let tenants: ITenantRepository;
    let sellers: IPlatformSellerRepository;
    let profiles: IProfileContactRepository;
    let orchestrator: TenantPlanReceiptReissueOrchestrator;

    beforeEach(() => {
        receipts = {listByPurchaseForWorkSpace: vi.fn(), listByPurchase: vi.fn(), voidReceipt: vi.fn(), reissue: vi.fn()};
        tenants = {findPlanPurchaseById: vi.fn().mockResolvedValue(purchase())} as unknown as ITenantRepository;
        sellers = {findSellerProfile: vi.fn().mockResolvedValue(SELLER)};
        profiles = {findContactsByIds: vi.fn().mockResolvedValue([{id: 'owner-1', name: 'สมชาย ใหม่', email: 'o@example.com'}])};
        orchestrator = new TenantPlanReceiptReissueOrchestrator(receipts, tenants, sellers, profiles);
    });

    it('Rule D: issues a new receipt with today\'s seller and owner name that replaces the latest voided one', async () => {
        vi.mocked(receipts.listByPurchase).mockResolvedValueOnce([
            makePlanReceipt({id: 'r-2', voidedAt: new Date('2026-11-22T00:00:00Z')}),
            makePlanReceipt({id: 'r-1', voidedAt: new Date('2026-11-21T00:00:00Z')}),
        ]);
        const issued = makePlanReceipt({id: 'r-3', receiptNo: 'RC000009', replacesReceiptId: 'r-2'});
        vi.mocked(receipts.reissue).mockResolvedValueOnce(issued);

        const result = await orchestrator.execute({purchaseId: 'purchase-1', actorId: 'admin-1'});

        expect(receipts.reissue).toHaveBeenCalledWith('purchase-1', {seller: SELLER, buyerOwnerName: 'สมชาย ใหม่', issuedBy: 'admin-1'}, 'r-2');
        expect(result).toBe(issued);
    });

    it('Rule D: refuses while the purchase still has an active receipt (void it first)', async () => {
        vi.mocked(receipts.listByPurchase).mockResolvedValueOnce([makePlanReceipt()]);
        await expect(orchestrator.execute({purchaseId: 'purchase-1', actorId: 'admin-1'})).rejects.toBeInstanceOf(PlanReceiptActiveExistsError);
        expect(receipts.reissue).not.toHaveBeenCalled();
    });

    it('Rule D: loses the race cleanly when another admin reissued at the same moment', async () => {
        vi.mocked(receipts.listByPurchase).mockResolvedValueOnce([makePlanReceipt({voidedAt: new Date()})]);
        vi.mocked(receipts.reissue).mockResolvedValueOnce('ACTIVE_EXISTS');
        await expect(orchestrator.execute({purchaseId: 'purchase-1', actorId: 'admin-1'})).rejects.toBeInstanceOf(PlanReceiptActiveExistsError);
    });

    it('D2: never issues a first receipt for an order approved before receipts existed', async () => {
        vi.mocked(receipts.listByPurchase).mockResolvedValueOnce([]);
        await expect(orchestrator.execute({purchaseId: 'purchase-1', actorId: 'admin-1'})).rejects.toBeInstanceOf(PlanReceiptReissueNotAllowedError);
    });

    it('only reissues for an approved purchase', async () => {
        vi.mocked(tenants.findPlanPurchaseById).mockResolvedValueOnce(purchase({status: 'PENDING'}));
        await expect(orchestrator.execute({purchaseId: 'purchase-1', actorId: 'admin-1'})).rejects.toBeInstanceOf(PlanReceiptReissueNotAllowedError);
    });

    it('answers an unknown purchase as not found', async () => {
        vi.mocked(tenants.findPlanPurchaseById).mockResolvedValueOnce(null);
        await expect(orchestrator.execute({purchaseId: 'nope', actorId: 'admin-1'})).rejects.toBeInstanceOf(TenantPlanPurchaseNotFoundError);
    });

    it('Rule B (D5): refuses to reissue while the seller details are incomplete', async () => {
        vi.mocked(receipts.listByPurchase).mockResolvedValueOnce([makePlanReceipt({voidedAt: new Date()})]);
        vi.mocked(sellers.findSellerProfile).mockResolvedValueOnce({...SELLER, address: null});
        await expect(orchestrator.execute({purchaseId: 'purchase-1', actorId: 'admin-1'})).rejects.toBeInstanceOf(SellerProfileIncompleteError);
    });
});
