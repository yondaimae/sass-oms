import {describe, it, expect} from 'vitest';
import {TenantPrismaRepository} from './tenant.prisma.repository';
import {PrismaClient} from '@/server/share/libs/prisma';
import {vi} from 'vitest';
import {issuePlanReceiptInTx} from './planReceipt.prisma.repository';

// ใบเสร็จออกด้วย helper ตัวเดียวกับ reissue — ตรวจ SQL จริงใน planReceipt.prisma.repository.int-spec.ts
vi.mock('./planReceipt.prisma.repository', () => ({
    issuePlanReceiptInTx: vi.fn(async () => ({receiptNo: 'RC000042'})),
}));

const RECEIPT_INPUT = {
    seller: {brandName: 'CodeNormal', legalName: 'นายทดสอบ', address: '1 ถนน', email: 'a@example.com', lineId: null},
    buyerOwnerName: 'สมชาย', issuedBy: 'admin-1',
};

const makePrisma = (findUniqueResult: unknown) =>
    ({
        workSpaces: {
            findUnique: vi.fn().mockResolvedValue(findUniqueResult),
        },
    }) as unknown as PrismaClient;

describe('TenantPrismaRepository.findAllowedFeatureKeysByWorkSpaceId()', () => {
    it('returns the plan\'s feature keys when there are no overrides', async () => {
        const prisma = makePrisma({
            tenant: {
                plan: {planFeatures: [{featureKey: 'room_management'}, {featureKey: 'dashboard_management'}]},
                tenantFeatureOverrides: [],
            },
        });
        const repo = new TenantPrismaRepository(prisma);

        const result = await repo.findAllowedFeatureKeysByWorkSpaceId('ws-1');

        expect(result.sort()).toEqual(['dashboard_management', 'room_management']);
    });

    it('Rule E: adds a feature granted via TenantFeatureOverride(allowed=true) even when the plan does not include it', async () => {
        const prisma = makePrisma({
            tenant: {
                plan: {planFeatures: [{featureKey: 'room_management'}]},
                tenantFeatureOverrides: [{featureKey: 'dashboard_management', allowed: true}],
            },
        });
        const repo = new TenantPrismaRepository(prisma);

        const result = await repo.findAllowedFeatureKeysByWorkSpaceId('ws-1');

        expect(result.sort()).toEqual(['dashboard_management', 'room_management']);
    });

    it('Rule F: removes a feature the plan includes when TenantFeatureOverride(allowed=false) revokes it', async () => {
        const prisma = makePrisma({
            tenant: {
                plan: {planFeatures: [{featureKey: 'room_management'}, {featureKey: 'dashboard_management'}]},
                tenantFeatureOverrides: [{featureKey: 'dashboard_management', allowed: false}],
            },
        });
        const repo = new TenantPrismaRepository(prisma);

        const result = await repo.findAllowedFeatureKeysByWorkSpaceId('ws-1');

        expect(result).toEqual(['room_management']);
    });

    it('returns an empty array when the workspace/tenant is not found', async () => {
        const prisma = makePrisma(null);
        const repo = new TenantPrismaRepository(prisma);

        const result = await repo.findAllowedFeatureKeysByWorkSpaceId('missing-ws');

        expect(result).toEqual([]);
    });
});

describe('TenantPrismaRepository.findFeatureLimitContextByWorkSpaceId()', () => {
    it('returns currentPeriodEnd so plan-limit checks can apply the paid-plan expiry rule', async () => {
        const currentPeriodEnd = new Date('2026-10-01T00:00:00Z');
        const prisma = makePrisma({
            tenant: {
                status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd,
                tenantFeatureOverrides: [],
                plan: {featureLimits: [{value: 10}]},
            },
        });
        const repo = new TenantPrismaRepository(prisma);

        const ctx = await repo.findFeatureLimitContextByWorkSpaceId('ws-1', 'room_management');

        expect(ctx).toMatchObject({status: 'ACTIVE', currentPeriodEnd, planLimitValue: 10});
    });
});

describe('TenantPrismaRepository — plan purchase review', () => {
    const DAY = 24 * 60 * 60 * 1000;

    const makeTxPrisma = (opts: {
        currentPeriodEnd?: Date | null; pending?: boolean; claimCount?: number;
        kind?: 'NEW' | 'RENEWAL' | 'UPGRADE'; fromPlanId?: string | null; tenantPlanId?: string;
    } = {}) => {
        const {
            currentPeriodEnd = null, pending = true, claimCount = 1,
            kind = 'RENEWAL', fromPlanId = 'Basic', tenantPlanId = fromPlanId ?? 'Basic',
        } = opts;
        const tx = {
            tenant: {
                findUnique: vi.fn().mockResolvedValue({currentPeriodEnd, planId: tenantPlanId}),
                update: vi.fn().mockResolvedValue({}),
            },
            tenantPlanPurchase: {
                findFirst: vi.fn().mockResolvedValue(pending ? {tenantId: 'tenant-1', planId: 'Basic', billingPeriodDays: 30, kind, fromPlanId, listPrice: 100} : null),
                updateMany: vi.fn().mockResolvedValue({count: claimCount}),
            },
        };
        const prisma = {
            $transaction: vi.fn(async (cb: (t: typeof tx) => unknown) => cb(tx)),
        } as unknown as PrismaClient;
        return {prisma, tx};
    };

    describe('createPlanOrder()', () => {
        const expiresAt = new Date('2026-09-30T00:00:00.000Z');
        const NOW_ORDER = new Date('2026-09-27T00:00:00.000Z');
        const props = {
            planId: 'Basic', amount: 100, listPrice: 100, billingPeriodDays: 30, actorId: 'u1',
            kind: 'RENEWAL' as const, creditAmount: 0, fromPlanId: 'Basic', fromPeriodEnd: new Date('2026-09-27T00:00:00.000Z'), expiresAt,
        };

        it('APP-18: inserts an AWAITING_PAYMENT order (no slip) with price/period snapshot + expiry and never touches the tenant', async () => {
            const create = vi.fn().mockResolvedValue({id: 'purchase-1', orderNo: 'PO000001'});
            const tenantUpdate = vi.fn();
            const prisma = {
                $queryRaw: vi.fn(),
                workSpaces: {findUnique: vi.fn().mockResolvedValue({tenantId: 'tenant-1'})},
                tenantPlanPurchase: {create, count: vi.fn().mockResolvedValue(0)},
                tenant: {update: tenantUpdate},
            } as unknown as PrismaClient;

            const result = await new TenantPrismaRepository(prisma).createPlanOrder('ws-1', props, NOW_ORDER);

            expect(result).toEqual({id: 'purchase-1', tenantId: 'tenant-1', orderNo: 'PO000001'});
            expect(create).toHaveBeenCalledWith({
                data: {
                    tenantId: 'tenant-1', workSpaceId: 'ws-1', planId: 'Basic', amount: 100, listPrice: 100, billingPeriodDays: 30,
                    actorId: 'u1', status: 'AWAITING_PAYMENT', kind: 'RENEWAL', creditAmount: 0, fromPlanId: 'Basic',
                    fromPeriodEnd: new Date('2026-09-27T00:00:00.000Z'), expiresAt,
                },
                select: {id: true, orderNo: true},
            });
            expect(tenantUpdate).not.toHaveBeenCalled();
        });

        it('returns null when the workspace does not exist', async () => {
            const prisma = {workSpaces: {findUnique: vi.fn().mockResolvedValue(null)}} as unknown as PrismaClient;
            expect(await new TenantPrismaRepository(prisma).createPlanOrder('missing', props, NOW_ORDER)).toBeNull();
        });

        // security review #2 — lock ต่อ tenant ก่อนตรวจซ้ำ แล้วไม่สร้างถ้ามีใบค้าง (คำขอพร้อมกันได้ใบเดียว)
        it('locks the tenant before re-checking, and returns OPEN_EXISTS without creating when an order is already open', async () => {
            const calls: string[] = [];
            const create = vi.fn();
            const prisma = {
                $queryRaw: vi.fn(async () => { calls.push('lock'); }),
                workSpaces: {findUnique: vi.fn().mockResolvedValue({tenantId: 'tenant-1'})},
                tenantPlanPurchase: {create, count: vi.fn(async () => { calls.push('count'); return 1; })},
            } as unknown as PrismaClient;

            expect(await new TenantPrismaRepository(prisma).createPlanOrder('ws-1', props, NOW_ORDER)).toBe('OPEN_EXISTS');
            expect(calls).toEqual(['lock', 'count']);
            expect(create).not.toHaveBeenCalled();
        });

        it('opens its own transaction when given the top-level client', async () => {
            const tx = {
                $queryRaw: vi.fn(),
                tenantPlanPurchase: {create: vi.fn().mockResolvedValue({id: 'p-1', orderNo: 'PO000001'}), count: vi.fn().mockResolvedValue(0)},
            };
            const $transaction = vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx));
            const prisma = {$transaction, workSpaces: {findUnique: vi.fn().mockResolvedValue({tenantId: 'tenant-1'})}} as unknown as PrismaClient;

            expect(await new TenantPrismaRepository(prisma).createPlanOrder('ws-1', props, NOW_ORDER)).toMatchObject({id: 'p-1'});
            expect($transaction).toHaveBeenCalledTimes(1);
            expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
        });
    });

    describe('hasOpenPlanPurchase()', () => {
        it('APP-18 Rule E/J: counts PENDING and not-yet-expired AWAITING_PAYMENT orders of the workspace tenant', async () => {
            const now = new Date('2026-09-27T00:00:00.000Z');
            const count = vi.fn().mockResolvedValue(1);
            const prisma = {
                workSpaces: {findUnique: vi.fn().mockResolvedValue({tenantId: 'tenant-1'})},
                tenantPlanPurchase: {count},
            } as unknown as PrismaClient;

            expect(await new TenantPrismaRepository(prisma).hasOpenPlanPurchase('ws-1', now)).toBe(true);
            expect(count).toHaveBeenCalledWith({
                where: {
                    tenantId: 'tenant-1', deletedAt: null,
                    OR: [{status: 'PENDING'}, {status: 'AWAITING_PAYMENT', OR: [{expiresAt: null}, {expiresAt: {gt: now}}]}],
                },
            });
        });
    });

    describe('approvePlanPurchase()', () => {
        const endWritten = (tx: ReturnType<typeof makeTxPrisma>['tx']): Date => tx.tenant.update.mock.calls[0][0].data.currentPeriodEnd;

        it('Rule E: claims the PENDING row and activates the tenant (planId, ACTIVE, extended period) in one transaction', async () => {
            const remainingEnd = new Date(Date.now() + 10 * DAY);
            const {prisma, tx} = makeTxPrisma({currentPeriodEnd: remainingEnd});

            const result = await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);

            expect(prisma.$transaction).toHaveBeenCalledTimes(1);
            expect(tx.tenantPlanPurchase.updateMany).toHaveBeenCalledWith({
                where: {id: 'purchase-1', status: 'PENDING', deletedAt: null},
                data: {status: 'APPROVED', reviewedBy: 'admin-1', reviewedAt: expect.any(Date), periodStart: expect.any(Date), periodEnd: expect.any(Date)},
            });
            expect(tx.tenant.update).toHaveBeenCalledWith({
                where: {id: 'tenant-1'},
                data: {planId: 'Basic', status: 'ACTIVE', currentPeriodEnd: expect.any(Date), planPrice: 100},
            });
            expect(endWritten(tx).getTime()).toBe(remainingEnd.getTime() + 30 * DAY);
            if (result === 'PLAN_CHANGED') throw new Error('expected approval, got PLAN_CHANGED');
            expect(result?.currentPeriodEnd.getTime()).toBe(remainingEnd.getTime() + 30 * DAY);
        });

        // BR-14 — docs/fix/business-rules/phase1-br-fixes.md
        it('BR-14: locks the price of the approved order on the tenant so the next renewal keeps it', async () => {
            const {prisma, tx} = makeTxPrisma();
            tx.tenantPlanPurchase.findFirst.mockResolvedValue({tenantId: 'tenant-1', planId: 'Basic', billingPeriodDays: 30, kind: 'RENEWAL', fromPlanId: 'Basic', listPrice: 79});

            await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);

            expect(tx.tenant.update.mock.calls[0][0].data.planPrice).toBe(79);
            expect(tx.tenantPlanPurchase.findFirst).toHaveBeenCalledWith(expect.objectContaining({
                select: expect.objectContaining({listPrice: true}),
            }));
        });

        it('Rule E: uses the purchase billingPeriodDays snapshot, not a hardcoded 30 days', async () => {
            const {prisma, tx} = makeTxPrisma();
            tx.tenantPlanPurchase.findFirst.mockResolvedValue({tenantId: 'tenant-1', planId: 'Starter', billingPeriodDays: 365, kind: 'RENEWAL', fromPlanId: 'Basic'});
            const before = Date.now();

            await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);

            expect(endWritten(tx).getTime()).toBeGreaterThanOrEqual(before + 365 * DAY);
            expect(endWritten(tx).getTime()).toBeLessThanOrEqual(Date.now() + 365 * DAY);
        });

        it('Rule D: returns null and leaves the tenant untouched when the purchase is not pending', async () => {
            const {prisma, tx} = makeTxPrisma({pending: false});
            expect(await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT)).toBeNull();
            expect(tx.tenant.update).not.toHaveBeenCalled();
        });

        it('Rule D: when a concurrent admin claims the row first (count 0) the tenant is not extended a second time', async () => {
            const {prisma, tx} = makeTxPrisma({claimCount: 0});
            expect(await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-2', RECEIPT_INPUT)).toBeNull();
            expect(tx.tenant.update).not.toHaveBeenCalled();
        });

        it('Rule I: NEW/UPGRADE purchases start a fresh period from approval — the old remaining days are not stacked on top', async () => {
            const remainingEnd = new Date(Date.now() + 10 * DAY);
            const {prisma, tx} = makeTxPrisma({currentPeriodEnd: remainingEnd, kind: 'UPGRADE'});
            const before = Date.now();

            await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);

            expect(endWritten(tx).getTime()).toBeGreaterThanOrEqual(before + 30 * DAY);
            expect(endWritten(tx).getTime()).toBeLessThanOrEqual(Date.now() + 30 * DAY);
        });

        it('Rule I: refuses to approve (and never claims the row) when the tenant plan no longer matches the fromPlanId snapshot', async () => {
            const {prisma, tx} = makeTxPrisma({tenantPlanId: 'Starter', fromPlanId: 'Basic'});

            const result = await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);

            expect(result).toBe('PLAN_CHANGED');
            expect(tx.tenantPlanPurchase.updateMany).not.toHaveBeenCalled();
            expect(tx.tenant.update).not.toHaveBeenCalled();
        });

        // ใบเสร็จรับเงิน — docs/feature/tenant/plan-purchase-receipt.md
        it('Rule E (receipt): stores the paid period on the purchase in the same claim (renewal starts at the old end)', async () => {
            const remainingEnd = new Date(Date.now() + 10 * DAY);
            const {prisma, tx} = makeTxPrisma({currentPeriodEnd: remainingEnd});

            await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);

            const claimData = tx.tenantPlanPurchase.updateMany.mock.calls[0][0].data;
            expect(claimData.periodStart.getTime()).toBe(remainingEnd.getTime());
            expect(claimData.periodEnd.getTime()).toBe(endWritten(tx).getTime());
            expect(claimData.reviewedAt.getTime()).toBeGreaterThan(0);
        });

        it('Rule B: issues the receipt inside the approval transaction after the tenant is activated and returns its number', async () => {
            const {prisma, tx} = makeTxPrisma();
            const order: string[] = [];
            tx.tenant.update.mockImplementation(async () => { order.push('tenant'); return {}; });
            vi.mocked(issuePlanReceiptInTx).mockImplementationOnce(async () => { order.push('receipt'); return {receiptNo: 'RC000042'} as never; });

            const result = await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);

            expect(issuePlanReceiptInTx).toHaveBeenCalledWith(tx, 'purchase-1', RECEIPT_INPUT);
            expect(order).toEqual(['tenant', 'receipt']);
            expect(result).toMatchObject({receiptNo: 'RC000042'});
        });

        it('Rule B: issues no receipt when the purchase is no longer pending, was claimed by another admin, or the plan changed', async () => {
            vi.mocked(issuePlanReceiptInTx).mockClear();
            for (const opts of [{pending: false}, {claimCount: 0}, {tenantPlanId: 'Starter', fromPlanId: 'Basic'}]) {
                const {prisma} = makeTxPrisma(opts);
                await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);
            }
            expect(issuePlanReceiptInTx).not.toHaveBeenCalled();
        });

        it('does not flag a plan change for legacy rows with no fromPlanId snapshot', async () => {
            const {prisma, tx} = makeTxPrisma({tenantPlanId: 'Starter', fromPlanId: null});
            const result = await new TenantPrismaRepository(prisma).approvePlanPurchase('purchase-1', 'admin-1', RECEIPT_INPUT);
            expect(result).not.toBe('PLAN_CHANGED');
            expect(tx.tenant.update).toHaveBeenCalled();
        });
    });

    describe('rejectPlanPurchase()', () => {
        it('APP-18 Rule F: returns only a PENDING row to AWAITING_PAYMENT with reviewer + reason + new expiry, never touching the tenant', async () => {
            const updateMany = vi.fn().mockResolvedValue({count: 1});
            const tenantUpdate = vi.fn();
            const prisma = {tenantPlanPurchase: {updateMany}, tenant: {update: tenantUpdate}} as unknown as PrismaClient;
            const expiresAt = new Date('2026-10-05T00:00:00.000Z');

            const ok = await new TenantPrismaRepository(prisma).rejectPlanPurchase('purchase-1', 'admin-1', 'ยอดไม่ตรง', expiresAt);

            expect(ok).toBe(true);
            expect(updateMany).toHaveBeenCalledWith({
                where: {id: 'purchase-1', status: 'PENDING', deletedAt: null},
                data: {status: 'AWAITING_PAYMENT', reviewedBy: 'admin-1', reviewedAt: expect.any(Date), rejectReason: 'ยอดไม่ตรง', expiresAt},
            });
            expect(tenantUpdate).not.toHaveBeenCalled();
        });

        it('Rule D: returns false when the row was no longer pending', async () => {
            const prisma = {tenantPlanPurchase: {updateMany: vi.fn().mockResolvedValue({count: 0})}} as unknown as PrismaClient;
            expect(await new TenantPrismaRepository(prisma).rejectPlanPurchase('purchase-1', 'admin-1', 'x', new Date())).toBe(false);
        });
    });
});

describe('TenantPrismaRepository — owner purchase history & cancel', () => {
    describe('findPlanPurchaseByWorkSpaceId()', () => {
        it('Rule C: scopes the lookup to the tenant that owns the caller workspace', async () => {
            const findFirst = vi.fn().mockResolvedValue(null);
            const prisma = {tenantPlanPurchase: {findFirst}} as unknown as PrismaClient;

            expect(await new TenantPrismaRepository(prisma).findPlanPurchaseByWorkSpaceId('ws-1', 'purchase-9')).toBeNull();
            expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
                where: {id: 'purchase-9', deletedAt: null, tenant: {workspaces: {some: {id: 'ws-1'}}}},
            }));
        });
    });

    describe('findPlanPurchaseSlipByWorkSpaceId()', () => {
        it('Rule I: reads only the slip path + bucket of the caller tenant purchase in one query (any status)', async () => {
            const findFirst = vi.fn().mockResolvedValue({slipUrl: 'plan-purchases/ws-1/a.png', slipBucket: 'platFormSlip'});
            const prisma = {tenantPlanPurchase: {findFirst}} as unknown as PrismaClient;

            const result = await new TenantPrismaRepository(prisma).findPlanPurchaseSlipByWorkSpaceId('ws-1', 'purchase-9');

            expect(result).toEqual({slipPath: 'plan-purchases/ws-1/a.png', slipBucket: 'platFormSlip'});
            expect(findFirst).toHaveBeenCalledTimes(1);
            expect(findFirst).toHaveBeenCalledWith({
                where: {id: 'purchase-9', deletedAt: null, tenant: {workspaces: {some: {id: 'ws-1'}}}},
                select: {slipUrl: true, slipBucket: true},
            });
        });

        it('Rule C: returns null for a purchase of another tenant', async () => {
            const prisma = {tenantPlanPurchase: {findFirst: vi.fn().mockResolvedValue(null)}} as unknown as PrismaClient;
            expect(await new TenantPrismaRepository(prisma).findPlanPurchaseSlipByWorkSpaceId('ws-1', 'other')).toBeNull();
        });
    });

    describe('cancelPlanPurchase()', () => {
        it('BR-25: marks only an AWAITING_PAYMENT row (no slip yet) CANCELED with canceledBy/canceledAt, never reviewedBy, and never touches the tenant', async () => {
            const updateMany = vi.fn().mockResolvedValue({count: 1});
            const tenantUpdate = vi.fn();
            const prisma = {tenantPlanPurchase: {updateMany}, tenant: {update: tenantUpdate}} as unknown as PrismaClient;

            expect(await new TenantPrismaRepository(prisma).cancelPlanPurchase('purchase-1', 'owner-1')).toBe(true);
            expect(updateMany).toHaveBeenCalledWith({
                where: {id: 'purchase-1', status: 'AWAITING_PAYMENT', deletedAt: null},
                data: {status: 'CANCELED', canceledBy: 'owner-1', canceledAt: expect.any(Date)},
            });
            expect(tenantUpdate).not.toHaveBeenCalled();
        });

        it('Rule B: returns false when a slip was attached or the order expired first (count 0)', async () => {
            const prisma = {tenantPlanPurchase: {updateMany: vi.fn().mockResolvedValue({count: 0})}} as unknown as PrismaClient;
            expect(await new TenantPrismaRepository(prisma).cancelPlanPurchase('purchase-1', 'owner-1')).toBe(false);
        });
    });

    describe('listPlanPurchaseHistoryByWorkSpaceId()', () => {
        const row = {
            id: 'purchase-1', kind: 'UPGRADE', amount: {toNumber: () => 167}, creditAmount: {toNumber: () => 33},
            billingPeriodDays: 30, status: 'CANCELED', rejectReason: null,
            createdAt: new Date('2026-09-24T00:00:00.000Z'), reviewedAt: null, canceledAt: new Date('2026-09-25T00:00:00.000Z'),
            plan: {name: 'Starter'}, fromPlan: {name: 'Basic'},
        };
        const makePrisma = (tenant: unknown = {tenantId: 'tenant-1'}) => {
            const findMany = vi.fn().mockResolvedValue([row]);
            const count = vi.fn().mockResolvedValue(11);
            const prisma = {
                workSpaces: {findUnique: vi.fn().mockResolvedValue(tenant)},
                tenantPlanPurchase: {findMany, count},
            } as unknown as PrismaClient;
            return {prisma, findMany, count};
        };

        it('lists only the caller tenant purchases, newest first, with the total for paging', async () => {
            const {prisma, findMany, count} = makePrisma();

            const result = await new TenantPrismaRepository(prisma).listPlanPurchaseHistoryByWorkSpaceId('ws-1', {skip: 10, take: 10});

            const where = {tenantId: 'tenant-1', deletedAt: null};
            expect(findMany).toHaveBeenCalledWith(expect.objectContaining({where, orderBy: {createdAt: 'desc'}, skip: 10, take: 10}));
            expect(count).toHaveBeenCalledWith({where});
            expect(result.total).toBe(11);
            expect(result.items).toEqual([{
                id: 'purchase-1', planName: 'Starter', fromPlanName: 'Basic', kind: 'UPGRADE', amount: 167, creditAmount: 33,
                billingPeriodDays: 30, status: 'CANCELED', rejectReason: null,
                createdAt: row.createdAt, reviewedAt: null, canceledAt: row.canceledAt,
            }]);
        });

        it('Rule G: never selects slip, reviewer or submitter columns', async () => {
            const {prisma, findMany} = makePrisma();

            await new TenantPrismaRepository(prisma).listPlanPurchaseHistoryByWorkSpaceId('ws-1', {skip: 0, take: 10});

            const select = findMany.mock.calls[0][0].select;
            for (const hidden of ['slipUrl', 'slipBucket', 'reviewedBy', 'actorId', 'canceledBy', 'note', 'tenant']) {
                expect(select).not.toHaveProperty(hidden);
            }
        });

        it('returns an empty page when the workspace does not exist', async () => {
            const {prisma, findMany} = makePrisma(null);

            expect(await new TenantPrismaRepository(prisma).listPlanPurchaseHistoryByWorkSpaceId('missing', {skip: 0, take: 10}))
                .toEqual({items: [], total: 0});
            expect(findMany).not.toHaveBeenCalled();
        });
    });
});

// แสดงโควตาบนการ์ดแผนหน้า /settings/plan — docs/feature/launch/phase1-sales-launch.md § 4
describe('TenantPrismaRepository.listPurchasablePlans()', () => {
    it('returns each plan with its room / workspace / user limits, null when the plan has no limit row', async () => {
        const findMany = vi.fn().mockResolvedValue([
            {
                id: 'Growth', name: 'Growth', price: {toNumber: () => 540}, billingPeriodDays: 30,
                featureLimits: [
                    {featureKey: 'workspace_management', value: 2},
                    {featureKey: 'user_management', value: 5},
                ],
            },
            {id: 'Open', name: 'Open', price: {toNumber: () => 0}, billingPeriodDays: 30, featureLimits: []},
        ]);
        const repo = new TenantPrismaRepository({plan: {findMany}} as unknown as PrismaClient);

        const result = await repo.listPurchasablePlans();

        expect(result).toEqual([
            {id: 'Growth', name: 'Growth', price: 540, billingPeriodDays: 30, limits: {workspaces: 2, users: 5}},
            {id: 'Open', name: 'Open', price: 0, billingPeriodDays: 30, limits: {workspaces: null, users: null}},
        ]);
        expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: {isPurchasable: true, deletedAt: null},
            include: {featureLimits: {where: {deletedAt: null}, select: {featureKey: true, value: true}}},
        }));
    });
});

describe('TenantPrismaRepository.findPlanLimitsForTenant()', () => {
    const build = (planLimits: unknown[], overrides: unknown[]) => {
        const featureLimitFindMany = vi.fn().mockResolvedValue(planLimits);
        const overrideFindMany = vi.fn().mockResolvedValue(overrides);
        const prisma = {
            featureLimit: {findMany: featureLimitFindMany},
            tenantFeatureOverride: {findMany: overrideFindMany},
        } as unknown as PrismaClient;
        return {repo: new TenantPrismaRepository(prisma), featureLimitFindMany, overrideFindMany};
    };

    it('BR-37: reads the target plan quota, with the tenant override value taking precedence', async () => {
        const {repo, featureLimitFindMany, overrideFindMany} = build(
            [{featureKey: 'workspace_management', value: 1}, {featureKey: 'user_management', value: 3}],
            [{featureKey: 'user_management', value: 25}],
        );

        expect(await repo.findPlanLimitsForTenant('tenant-1', 'Basic')).toEqual({workspaces: 1, users: 25});
        expect(featureLimitFindMany).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({planId: 'Basic', deletedAt: null}),
        }));
        expect(overrideFindMany).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({tenantId: 'tenant-1', deletedAt: null}),
        }));
    });

    it('Rule D: reads only the workspace and user quotas — room_management is no longer a plan quota', async () => {
        const {repo, featureLimitFindMany} = build([{featureKey: 'room_management', value: 10}], []);

        expect(await repo.findPlanLimitsForTenant('tenant-1', 'Basic')).toEqual({workspaces: null, users: null});
        expect(featureLimitFindMany).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({featureKey: {in: ['workspace_management', 'user_management']}}),
        }));
    });

    it('BR-37: an override without a value keeps the plan quota', async () => {
        const {repo} = build([{featureKey: 'workspace_management', value: 1}], [{featureKey: 'workspace_management', value: null}]);
        expect(await repo.findPlanLimitsForTenant('tenant-1', 'Basic')).toEqual({workspaces: 1, users: null});
    });
});

describe('TenantPrismaRepository — BR-14 price lock', () => {
    it('BR-14: an admin setting the plan by hand clears the locked price (no price was paid for it)', async () => {
        const update = vi.fn().mockResolvedValue({id: 'tenant-1'});
        const prisma = {tenant: {findFirst: vi.fn().mockResolvedValue({id: 'tenant-1'}), update}} as unknown as PrismaClient;

        await new TenantPrismaRepository(prisma).updatePlan('tenant-1', {planId: 'Reference', status: 'ACTIVE', currentPeriodEnd: null});

        expect(update.mock.calls[0][0].data.planPrice).toBeNull();
    });

    it('BR-14: the tenant summary carries the locked price as a number', async () => {
        const prisma = {
            workSpaces: {
                findUnique: vi.fn().mockResolvedValue({
                    tenant: {planId: 'Basic', status: 'ACTIVE', trialEndsAt: null, currentPeriodEnd: null, planPrice: {toNumber: () => 79}, plan: {name: 'Basic'}},
                }),
            },
        } as unknown as PrismaClient;

        expect(await new TenantPrismaRepository(prisma).findSummaryByWorkSpaceId('ws-1')).toMatchObject({planId: 'Basic', planPrice: 79});
    });
});

describe('TenantPrismaRepository.countTenantsOnPlan()', () => {
    it('BR-80: counts live tenants on the plan, leaving out the tenant being assigned', async () => {
        const count = vi.fn().mockResolvedValue(7);
        const prisma = {tenant: {count}} as unknown as PrismaClient;

        expect(await new TenantPrismaRepository(prisma).countTenantsOnPlan('Reference', 'tenant-1')).toBe(7);
        expect(count).toHaveBeenCalledWith({where: {planId: 'Reference', deletedAt: null, id: {not: 'tenant-1'}}});
    });
});
