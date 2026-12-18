import {describe, it, expect, afterAll, vi} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {TenantPrismaRepository} from './tenant.prisma.repository';
import {nextReceiptNumber, PlanReceiptPrismaRepository} from './planReceipt.prisma.repository';
import {formatReceiptNo} from '@/server/tenant/domain/services/planReceipt.service';
import {PlanReceiptIssueInput, PlanReceiptSeller} from '@/server/tenant/domain/repositories/planReceipt.repository';
import {isEncryptedPII} from '@/server/share/libs/crypto/piiCipher';
import {PLATFORM_SLIP_BUCKET} from '@/server/share/constants/storageBuckets';

// ใบเสร็จรับเงินค่าแผน — docs/feature/tenant/plan-purchase-receipt.md (Rule A-E)
// ยิง dev DB จริง — ทุกข้อ rollback ทั้งหมด (ตัวนับเลขใบเสร็จกลับเป็นค่าเดิมด้วย เพราะเป็น row ใน transaction ไม่ใช่ SEQUENCE)
class Rollback extends Error {
}

const TX = {timeout: 60000, maxWait: 20000};

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, TX)).rejects.toBeInstanceOf(Rollback);
};

// คำสั่งสุดท้ายใน transaction ต้องถูก DB ปฏิเสธ (Postgres ยกเลิกทั้ง transaction จึงไม่มีอะไรค้าง)
const expectRejectedByDatabase = async (fn: (tx: ITransactionClient) => Promise<unknown>, pattern: RegExp) => {
    let reachedEnd = false;
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        reachedEnd = true;
        throw new Rollback();
    }, TX)).rejects.toThrow(pattern);
    expect(reachedEnd).toBe(false);
};

const DAY = 24 * 60 * 60 * 1000;
const OWNER_ID = '00000000-0000-4000-8000-0000000000b1';
const ADMIN_ID = '00000000-0000-4000-8000-0000000000b2';
const marker = `itest-receipt-${Date.now().toString(36)}`;

const SELLER_1: PlanReceiptSeller = {brandName: 'CodeNormal', legalName: 'itest ผู้ขาย หนึ่ง', address: 'itest ที่อยู่ 1', email: 'itest1@example.com', lineId: '@itest1'};
const SELLER_2: PlanReceiptSeller = {brandName: 'CodeNormal', legalName: 'itest ผู้ขาย สอง', address: 'itest ที่อยู่ 2', email: null, lineId: '@itest2'};
const input = (seller = SELLER_1, buyerOwnerName = 'itest เจ้าของ'): PlanReceiptIssueInput => ({seller, buyerOwnerName, issuedBy: ADMIN_ID});

const counterValue = async (tx: ITransactionClient) =>
    (await tx.planReceiptCounter.findUniqueOrThrow({where: {id: 'default'}})).lastNo;

// tenant + หอ + ใบสั่งซื้อที่แนบสลิปแล้ว (PENDING) — kind RENEWAL ต่อท้ายวันสิ้นสุดเดิม
const setup = async (tx: ITransactionClient, label = 'a') => {
    const plan = await tx.plan.create({data: {id: `${marker}-${label}-plan`, name: `itest แผน ${label}`, price: 249, billingPeriodDays: 30, isPurchasable: true}});
    const currentPeriodEnd = new Date(Date.now() + 5 * DAY);
    const tenant = await tx.tenant.create({data: {name: 'Default', planId: plan.id, status: 'ACTIVE', currentPeriodEnd}});
    const workspace = await tx.workSpaces.create({data: {name: `itest หอ ${label}`, tenantId: tenant.id}});
    const purchase = await tx.tenantPlanPurchase.create({
        data: {
            tenantId: tenant.id, workSpaceId: workspace.id, planId: plan.id, amount: 249, listPrice: 249, billingPeriodDays: 30,
            actorId: OWNER_ID, status: 'PENDING', kind: 'RENEWAL', creditAmount: 0, fromPlanId: plan.id, fromPeriodEnd: currentPeriodEnd,
            slipUrl: `plan-purchases/${workspace.id}/${marker}.png`, slipBucket: PLATFORM_SLIP_BUCKET, slipSubmittedAt: new Date(),
        },
    });
    return {plan, tenant, workspace, purchase, currentPeriodEnd, tenants: new TenantPrismaRepository(tx), receipts: new PlanReceiptPrismaRepository(tx)};
};

const approve = async (ctx: Awaited<ReturnType<typeof setup>>, receiptInput = input()) => {
    const result = await ctx.tenants.approvePlanPurchase(ctx.purchase.id, ADMIN_ID, receiptInput);
    if (!result || result === 'PLAN_CHANGED') throw new Error(`expected approval, got ${result}`);
    return result;
};

describe.skipIf(!process.env.DATABASE_URL)('PlanPurchaseReceipt (DB)', () => {
    afterAll(() => prisma.$disconnect());

    describe('Rule B: a receipt is issued only with the approval, in the same transaction', () => {
        it('issues the next RC number with a full snapshot and stores the paid period on the purchase', async () => {
            await inRolledBackTransaction(async (tx) => {
                const before = await counterValue(tx);
                const ctx = await setup(tx);

                const result = await approve(ctx);

                expect(result.receiptNo).toBe(formatReceiptNo(before + 1));
                const [receipt] = await ctx.receipts.listByPurchase(ctx.purchase.id);
                expect(receipt).toMatchObject({
                    receiptNo: result.receiptNo, purchaseId: ctx.purchase.id, tenantId: ctx.tenant.id,
                    seller: SELLER_1, buyer: {dormName: 'itest หอ a', ownerName: 'itest เจ้าของ'},
                    orderNo: ctx.purchase.orderNo, planName: 'itest แผน a', kind: 'RENEWAL', billingPeriodDays: 30,
                    listPrice: 249, creditAmount: 0, amount: 249, paymentMethod: 'BANK_TRANSFER', voidedAt: null,
                });
                // Rule E — รอบต่ออายุเริ่มที่วันสิ้นสุดเดิม และตรงกับที่ tenant ถูกต่ออายุใน transaction เดียวกัน
                const stored = await tx.tenantPlanPurchase.findUniqueOrThrow({where: {id: ctx.purchase.id}});
                const tenant = await tx.tenant.findUniqueOrThrow({where: {id: ctx.tenant.id}});
                expect(stored.periodStart?.getTime()).toBe(ctx.currentPeriodEnd.getTime());
                expect(stored.periodEnd?.getTime()).toBe(tenant.currentPeriodEnd?.getTime());
                expect(receipt.periodStart.getTime()).toBe(stored.periodStart?.getTime());
                expect(receipt.periodEnd.getTime()).toBe(stored.periodEnd?.getTime());
                expect(receipt.paidAt.getTime()).toBe(stored.reviewedAt?.getTime());
                expect(receipt.slipSubmittedAt?.getTime()).toBe(ctx.purchase.slipSubmittedAt?.getTime());
            });
        });

        it('encrypts the seller and owner details on the receipt row', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ctx = await setup(tx);
                await approve(ctx);

                const raw = await tx.planPurchaseReceipt.findFirstOrThrow({where: {purchaseId: ctx.purchase.id}});
                for (const field of ['sellerLegalName', 'sellerAddress', 'sellerEmail', 'sellerLineId', 'buyerOwnerName'] as const) {
                    expect(isEncryptedPII(raw[field]!), field).toBe(true);
                }
                expect(raw.sellerBrandName).toBe('CodeNormal');
            });
        });

        it('issues no receipt and consumes no number when the approval is refused (PLAN_CHANGED)', async () => {
            await inRolledBackTransaction(async (tx) => {
                const before = await counterValue(tx);
                const ctx = await setup(tx);
                const other = await tx.plan.create({data: {id: `${marker}-other`, name: 'itest อื่น', price: 1, billingPeriodDays: 30}});
                await tx.tenant.update({where: {id: ctx.tenant.id}, data: {planId: other.id}});

                expect(await ctx.tenants.approvePlanPurchase(ctx.purchase.id, ADMIN_ID, input())).toBe('PLAN_CHANGED');
                expect(await counterValue(tx)).toBe(before);
                expect(await tx.planPurchaseReceipt.count({where: {purchaseId: ctx.purchase.id}})).toBe(0);
            });
        });

        it('issues exactly one receipt when the same purchase is approved twice', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ctx = await setup(tx);
                await approve(ctx);
                expect(await ctx.tenants.approvePlanPurchase(ctx.purchase.id, ADMIN_ID, input())).toBeNull();
                expect(await tx.planPurchaseReceipt.count({where: {purchaseId: ctx.purchase.id}})).toBe(1);
            });
        });
    });

    describe('Rule A: receipt numbers are unique, never reused and have no gaps', () => {
        it('gives consecutive approvals consecutive numbers', async () => {
            await inRolledBackTransaction(async (tx) => {
                const first = await approve(await setup(tx, 'a'));
                const second = await approve(await setup(tx, 'b'));
                expect(Number(second.receiptNo.slice(2))).toBe(Number(first.receiptNo.slice(2)) + 1);
            });
        });

        it('serializes concurrent approvals on the counter: the second waits, and a rolled-back number is handed out again', async () => {
            let release!: () => void;
            const gate = new Promise<void>((resolve) => { release = resolve; });
            let firstNo: number | undefined;
            let secondNo: number | undefined;

            const first = prisma.$transaction(async (tx) => {
                firstNo = await nextReceiptNumber(tx);
                await gate;
                throw new Rollback();
            }, TX);
            await vi.waitFor(() => expect(firstNo).toBeDefined(), {timeout: 20000, interval: 100});

            const second = prisma.$transaction(async (tx) => {
                secondNo = await nextReceiptNumber(tx);
                throw new Rollback();
            }, TX);
            // ยังถือ row lock อยู่ — อีก transaction (เช่น replica อีกตัว) ต้องรอ ได้เลขซ้ำไม่ได้
            await new Promise((resolve) => setTimeout(resolve, 1500));
            expect(secondNo).toBeUndefined();

            release();
            await expect(first).rejects.toBeInstanceOf(Rollback);
            await expect(second).rejects.toBeInstanceOf(Rollback);
            // transaction แรก rollback → เลขนั้นไม่ถูกใช้ จึงกลับมาให้ transaction ถัดไป (ไม่มีเลขข้าม)
            expect(secondNo).toBe(firstNo);
        }, 60000);

        it('rejects a duplicate receipt number at the database level', async () => {
            await expectRejectedByDatabase(async (tx) => {
                const ctx = await setup(tx);
                const {receiptNo} = await approve(ctx);
                const row = await tx.planPurchaseReceipt.findFirstOrThrow({where: {receiptNo}});
                const {id: _id, ...copy} = row;
                void _id;
                await tx.planPurchaseReceipt.create({data: {...copy, voidedAt: new Date(), voidedBy: ADMIN_ID, voidReason: 'dup'}});
            }, /receiptNo|Unique constraint/i);
        });
    });

    describe('Rule C: an issued receipt never changes', () => {
        it('keeps the original seller after the seller details change for later receipts', async () => {
            await inRolledBackTransaction(async (tx) => {
                const first = await setup(tx, 'a');
                await approve(first, input(SELLER_1));
                await approve(await setup(tx, 'b'), input(SELLER_2));

                const [receipt] = await first.receipts.listByPurchase(first.purchase.id);
                expect(receipt.seller).toEqual(SELLER_1);
            });
        });

        it('keeps the original dorm name, plan name and amount after they are changed', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ctx = await setup(tx);
                await approve(ctx);
                await tx.workSpaces.update({where: {id: ctx.workspace.id}, data: {name: 'itest ชื่อใหม่'}});
                await tx.plan.update({where: {id: ctx.plan.id}, data: {name: 'itest แผนใหม่', price: 999}});

                const [receipt] = await ctx.receipts.listByPurchase(ctx.purchase.id);
                expect(receipt).toMatchObject({buyer: {dormName: 'itest หอ a'}, planName: 'itest แผน a', amount: 249});
            });
        });

        it('rejects an UPDATE of a snapshot column at the database level', async () => {
            await expectRejectedByDatabase(async (tx) => {
                const ctx = await setup(tx);
                const {receiptNo} = await approve(ctx);
                await tx.planPurchaseReceipt.update({where: {receiptNo}, data: {amount: 1}});
            }, /immutable/i);
        });

        it('rejects a DELETE of a receipt at the database level', async () => {
            await expectRejectedByDatabase(async (tx) => {
                const ctx = await setup(tx);
                const {receiptNo} = await approve(ctx);
                await tx.planPurchaseReceipt.delete({where: {receiptNo}});
            }, /immutable/i);
        });

        it('rejects un-voiding a voided receipt at the database level', async () => {
            await expectRejectedByDatabase(async (tx) => {
                const ctx = await setup(tx);
                const {receiptNo} = await approve(ctx);
                const [receipt] = await ctx.receipts.listByPurchase(ctx.purchase.id);
                await ctx.receipts.voidReceipt(receipt.id, ADMIN_ID, 'itest void');
                await tx.planPurchaseReceipt.update({where: {receiptNo}, data: {voidedAt: null, voidedBy: null, voidReason: null}});
            }, /immutable|void/i);
        });
    });

    describe('Rule D: void and reissue', () => {
        it('voids with a reason, keeps the row and leaves the tenant plan untouched; a second void is refused', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ctx = await setup(tx);
                await approve(ctx);
                const tenantBefore = await tx.tenant.findUniqueOrThrow({where: {id: ctx.tenant.id}});
                const [receipt] = await ctx.receipts.listByPurchase(ctx.purchase.id);

                const voided = await ctx.receipts.voidReceipt(receipt.id, ADMIN_ID, 'itest ชื่อหอผิด');

                expect(voided).toMatchObject({id: receipt.id, voidReason: 'itest ชื่อหอผิด', voidedAt: expect.any(Date)});
                const raw = await tx.planPurchaseReceipt.findUniqueOrThrow({where: {id: receipt.id}});
                expect(raw.voidedBy).toBe(ADMIN_ID);
                expect(await ctx.receipts.voidReceipt(receipt.id, ADMIN_ID, 'again')).toBe('ALREADY_VOID');
                expect(await ctx.receipts.voidReceipt('does-not-exist', ADMIN_ID, 'x')).toBeNull();
                const tenantAfter = await tx.tenant.findUniqueOrThrow({where: {id: ctx.tenant.id}});
                expect(tenantAfter).toMatchObject({planId: tenantBefore.planId, status: tenantBefore.status, currentPeriodEnd: tenantBefore.currentPeriodEnd});
            });
        });

        it('reissues with a new number and a fresh snapshot that points at the voided receipt', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ctx = await setup(tx);
                const {receiptNo: firstNo} = await approve(ctx);
                const [first] = await ctx.receipts.listByPurchase(ctx.purchase.id);
                await ctx.receipts.voidReceipt(first.id, ADMIN_ID, 'itest ชื่อเจ้าของผิด');

                const reissued = await ctx.receipts.reissue(ctx.purchase.id, input(SELLER_2, 'itest เจ้าของ ใหม่'), first.id);

                if (typeof reissued === 'string') throw new Error(`expected a receipt, got ${reissued}`);
                expect(Number(reissued.receiptNo.slice(2))).toBe(Number(firstNo.slice(2)) + 1);
                expect(reissued).toMatchObject({
                    replacesReceiptId: first.id, seller: SELLER_2, buyer: {ownerName: 'itest เจ้าของ ใหม่'},
                    periodStart: first.periodStart, periodEnd: first.periodEnd, paidAt: first.paidAt, voidedAt: null,
                });
                const all = await ctx.receipts.listByPurchase(ctx.purchase.id);
                expect(all.map((receipt) => receipt.receiptNo)).toEqual([reissued.receiptNo, firstNo]);
            });
        });

        it('refuses a reissue while an active receipt exists and consumes no number', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ctx = await setup(tx);
                await approve(ctx);
                const before = await counterValue(tx);

                expect(await ctx.receipts.reissue(ctx.purchase.id, input(), null)).toBe('ACTIVE_EXISTS');
                expect(await counterValue(tx)).toBe(before);
            });
        });

        it('blocks a second active receipt for the same order at the database level', async () => {
            await expectRejectedByDatabase(async (tx) => {
                const ctx = await setup(tx);
                const {receiptNo} = await approve(ctx);
                const row = await tx.planPurchaseReceipt.findFirstOrThrow({where: {receiptNo}});
                const {id: _id, ...copy} = row;
                void _id;
                await tx.planPurchaseReceipt.create({data: {...copy, receiptNo: `${receiptNo}-dup`}});
            }, /active|Unique constraint/i);
        });
    });

    describe('Rule G: owners only see receipts of their own tenant', () => {
        it('returns the receipts through any workspace of the tenant and nothing through another tenant', async () => {
            await inRolledBackTransaction(async (tx) => {
                const ctx = await setup(tx, 'a');
                const other = await setup(tx, 'b');
                await approve(ctx);

                expect(await ctx.receipts.listByPurchaseForWorkSpace(ctx.workspace.id, ctx.purchase.id)).toHaveLength(1);
                expect(await ctx.receipts.listByPurchaseForWorkSpace(other.workspace.id, ctx.purchase.id)).toEqual([]);
            });
        });
    });
});
