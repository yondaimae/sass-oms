import {describe, it, expect, afterAll} from 'vitest';
import {ITransactionClient, prisma} from '@/server/share/libs/prisma';
import {TenantPrismaRepository} from './tenant.prisma.repository';
import {PLATFORM_SLIP_BUCKET} from '@/server/share/constants/storageBuckets';
import {createHash} from 'crypto';

// APP-18 — ใบสั่งซื้อแผน (docs/feature/launch/phase1-sales-launch.md § 3)
// ยิง dev DB จริง — ทุกข้อเขียนใน transaction แล้ว throw ทิ้งท้าย → rollback ไม่เหลือข้อมูล (sequence ของ orderNo เดินไปข้างหน้าได้ ไม่เป็นไร)
class Rollback extends Error {
}

const inRolledBackTransaction = async (fn: (tx: ITransactionClient) => Promise<void>) => {
    await expect(prisma.$transaction(async (tx) => {
        await fn(tx);
        throw new Rollback();
    }, {timeout: 60000})).rejects.toBeInstanceOf(Rollback);
};

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2031-01-10T00:00:00.000Z');
const OWNER_ID = '00000000-0000-4000-8000-0000000000a1';
const ADMIN_ID = '00000000-0000-4000-8000-0000000000a2';
const marker = `itest-order-${Date.now().toString(36)}`;

const setup = async (tx: ITransactionClient) => {
    const plan = await tx.plan.create({data: {id: `${marker}-plan`, name: 'itest plan', price: 240, billingPeriodDays: 30, isPurchasable: true}});
    const tenant = await tx.tenant.create({data: {name: marker, planId: plan.id, status: 'TRIALING'}});
    const workspace = await tx.workSpaces.create({data: {name: marker, tenantId: tenant.id}});
    return {plan, tenant, workspace, repo: new TenantPrismaRepository(tx)};
};

const issue = async (repo: TenantPrismaRepository, workSpaceId: string, planId: string, expiresAt: Date, now: Date = NOW) => {
    const created = await repo.createPlanOrder(workSpaceId, {
        planId, amount: 240, listPrice: 240, billingPeriodDays: 30, actorId: OWNER_ID,
        kind: 'NEW', creditAmount: 0, fromPlanId: planId, fromPeriodEnd: null, expiresAt,
    }, now);
    if (created === 'OPEN_EXISTS') throw new Error('unexpected OPEN_EXISTS');
    return created;
};

// hash ไม่ชนแถวจริงของ dev (สุ่มจาก marker ของรอบนี้)
const sha = (label: string) => createHash('sha256').update(`${marker}-${label}`).digest('hex');
const slip = (workSpaceId: string, name = 'a') => ({
    slipPath: `plan-purchases/${workSpaceId}/${name}.png`, slipBucket: PLATFORM_SLIP_BUCKET, note: undefined, slipSha256: sha(name),
});

describe.skipIf(!process.env.DATABASE_URL)('TenantPrismaRepository — plan purchase orders (DB)', () => {
    afterAll(() => prisma.$disconnect());

    it('issues an AWAITING_PAYMENT order with a unique PO order number and no slip', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const first = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));
            await tx.tenantPlanPurchase.update({where: {id: first!.id}, data: {status: 'CANCELED'}});
            const second = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));

            expect(first!.orderNo).toMatch(/^PO\d{6,}$/);
            expect(second!.orderNo).toMatch(/^PO\d{6,}$/);
            expect(second!.orderNo).not.toBe(first!.orderNo);
            const record = await repo.findPlanPurchaseById(first!.id);
            expect(record).toMatchObject({status: 'CANCELED', slipPath: null, orderNo: first!.orderNo, listPrice: 240});
        });
    });

    it('Rule E/J: an open order blocks a new one until it expires; a PENDING one blocks regardless of expiry', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const order = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));

            expect(await repo.hasOpenPlanPurchase(workspace.id, NOW)).toBe(true);
            // Rule J — เลยวันหมดอายุแล้วไม่บล็อก
            expect(await repo.hasOpenPlanPurchase(workspace.id, new Date(NOW.getTime() + 4 * DAY))).toBe(false);

            // แนบสลิปแล้ว (PENDING) — บล็อกเสมอแม้เลยวันหมดอายุของใบ
            expect(await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), NOW)).toBe(true);
            expect(await repo.hasOpenPlanPurchase(workspace.id, new Date(NOW.getTime() + 10 * DAY))).toBe(true);
        });
    });

    it('Rule C/D: attaches a slip only while the order is AWAITING_PAYMENT and not expired', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const order = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));

            // Rule D — หมดอายุแล้วแนบไม่ได้ (เงื่อนไขอยู่ใน update เอง ไม่ใช่แค่ใน orchestrator)
            expect(await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), new Date(NOW.getTime() + 4 * DAY))).toBe(false);

            expect(await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), NOW)).toBe(true);
            const record = await repo.findPlanPurchaseById(order!.id);
            expect(record).toMatchObject({status: 'PENDING', slipPath: `plan-purchases/${workspace.id}/a.png`, slipSubmittedAt: NOW});

            // แนบซ้ำไม่ได้ (ไม่ใช่ AWAITING_PAYMENT แล้ว)
            expect(await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), NOW)).toBe(false);
        });
    });

    // security review #2 — ตรวจ "1 ใบค้าง" ซ้ำใน transaction เดียวกับที่สร้าง (+ advisory lock ต่อ tenant กันคำขอพร้อมกัน)
    it('Rule E: refuses to create a second order while one is open, and allows it once that one has expired', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));
            const props = {
                planId: plan.id, amount: 240, listPrice: 240, billingPeriodDays: 30, actorId: OWNER_ID,
                kind: 'NEW' as const, creditAmount: 0, fromPlanId: plan.id, fromPeriodEnd: null, expiresAt: new Date(NOW.getTime() + 3 * DAY),
            };

            expect(await repo.createPlanOrder(workspace.id, props, NOW)).toBe('OPEN_EXISTS');
            const later = new Date(NOW.getTime() + 4 * DAY);
            expect(await repo.createPlanOrder(workspace.id, {...props, expiresAt: new Date(later.getTime() + 3 * DAY)}, later))
                .toMatchObject({orderNo: expect.stringMatching(/^PO\d{6,}$/)});
        });
    });

    // security review #1 — ไฟล์ที่ใบไหนอ้างถึงอยู่ (รวมใบที่ยกเลิก/ถูกตีกลับ) เป็นหลักฐาน ห้ามลบตอนแนบไม่สำเร็จ
    it('knows whether a slip path is referenced by any order, including canceled ones', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const order = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));
            const path = slip(workspace.id).slipPath;

            expect(await repo.isPlanPurchaseSlipReferenced(path)).toBe(false);
            await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), NOW);
            expect(await repo.isPlanPurchaseSlipReferenced(path)).toBe(true);
            await tx.tenantPlanPurchase.update({where: {id: order!.id}, data: {status: 'CANCELED'}});
            expect(await repo.isPlanPurchaseSlipReferenced(path)).toBe(true);
            expect(await repo.isPlanPurchaseSlipReferenced(`plan-purchases/${workspace.id}/other.png`)).toBe(false);
        });
    });

    // A6 — job เก็บกวาดเช็คทีละชุด (docs/fix/security/slip-upload-abuse.md)
    it('Rule I: finds which of a batch of slip paths an order references, including canceled orders', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const order = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));
            await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), NOW);
            await tx.tenantPlanPurchase.update({where: {id: order!.id}, data: {status: 'CANCELED'}});
            const used = slip(workspace.id).slipPath;
            const orphan = `plan-purchases/${workspace.id}/orphan.png`;

            expect(await repo.findReferencedPlanPurchaseSlips([used, orphan])).toEqual([used]);
            expect(await repo.findReferencedPlanPurchaseSlips([])).toEqual([]);
        });
    });

    // A5 — สลิปซ้ำ (docs/fix/security/slip-upload-abuse.md)
    it('Rule K: stores the slip hash on attach and finds every order with that hash, whatever its status', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const first = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));
            await repo.attachPlanPurchaseSlip(first!.id, slip(workspace.id, 'dup'), NOW);
            await tx.tenantPlanPurchase.update({where: {id: first!.id}, data: {status: 'REJECTED'}});
            const second = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));
            await repo.attachPlanPurchaseSlip(second!.id, {...slip(workspace.id, 'dup'), slipPath: `plan-purchases/${workspace.id}/dup-2.png`}, NOW);

            expect((await repo.findPlanPurchaseById(second!.id))?.slipSha256).toBe(sha('dup'));
            const found = await repo.findPlanPurchasesBySlipSha256([sha('dup'), sha('none')]);
            expect(found.map((order) => order.id).sort()).toEqual([first!.id, second!.id].sort());
            expect(found.every((order) => order.slipSha256 === sha('dup'))).toBe(true);
        });
    });

    it('Rule F: admin reject returns the order to AWAITING_PAYMENT with the reason and the new expiry, and allows re-attach', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const order = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));
            await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), NOW);
            const extended = new Date(NOW.getTime() + 8 * DAY);

            expect(await repo.rejectPlanPurchase(order!.id, ADMIN_ID, 'ยอดไม่ตรง', extended)).toBe(true);
            expect(await repo.findPlanPurchaseById(order!.id)).toMatchObject({
                status: 'AWAITING_PAYMENT', rejectReason: 'ยอดไม่ตรง', expiresAt: extended,
            });
            // ปฏิเสธซ้ำไม่ได้ (ไม่ใช่ PENDING แล้ว)
            expect(await repo.rejectPlanPurchase(order!.id, ADMIN_ID, 'ซ้ำ', extended)).toBe(false);

            expect(await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), new Date(NOW.getTime() + 5 * DAY))).toBe(true);
        });
    });

    it('Rule H: changing Plan.price after issue does not change the issued order amount', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const order = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));

            await tx.plan.update({where: {id: plan.id}, data: {price: 999}});

            expect(await repo.findPlanPurchaseById(order!.id)).toMatchObject({amount: 240, listPrice: 240});
        });
    });

    it('BR-25: cancel loses to a slip attached first — an order with a slip can no longer be canceled', async () => {
        await inRolledBackTransaction(async (tx) => {
            const {plan, workspace, repo} = await setup(tx);
            const order = await issue(repo, workspace.id, plan.id, new Date(NOW.getTime() + 3 * DAY));
            await repo.attachPlanPurchaseSlip(order!.id, slip(workspace.id), NOW);

            // owner อ่านเห็น AWAITING_PAYMENT แต่ระหว่างนั้นแนบสลิปไปแล้ว → ยกเลิกแพ้ ใบยังรอแอดมินตรวจ
            expect(await repo.cancelPlanPurchase(order!.id, OWNER_ID)).toBe(false);
            expect((await repo.findPlanPurchaseById(order!.id))?.status).toBe('PENDING');
        });
    });
});
