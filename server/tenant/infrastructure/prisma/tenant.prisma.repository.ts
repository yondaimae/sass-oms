import {
    ITenantRepository,
    PlanLimits,
    PlanPurchaseHistoryItem,
    PlanPurchaseLatest,
    PlanPurchaseRecord,
    PlanPurchaseStatusValue,
    TenantFeatureLimitContext,
    TenantPlanSummary,
    TenantSummary,
} from "@/server/tenant/domain/repositories/tenant.repository";
import {TenantEntity, TenantStatusValue} from "@/server/tenant/domain/entities/tenant.entity";
import {ITransactionClient, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {computeNextPeriod} from "@/server/tenant/domain/services/planPeriod.service";
import {PlanReceiptIssueInput} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {issuePlanReceiptInTx} from "@/server/tenant/infrastructure/prisma/planReceipt.prisma.repository";
import {PlanChangeKind} from "@/server/tenant/domain/services/planChangePricing.service";

type PrismaClientLike = PrismaClient | ITransactionClient;

// featureKey ของโควตาแต่ละตัวใน PlanLimits
const QUOTA_FEATURE_KEYS = {rooms: 'room_management', workspaces: 'workspace_management', users: 'user_management'} as const;

// join ที่ใช้ทุกครั้งที่ต้องได้ tenant + workspace + ชื่อแผนของแถวการซื้อ
const PURCHASE_INCLUDE = {
    plan: {select: {name: true}},
    fromPlan: {select: {name: true}},
    tenant: {
        select: {
            name: true,
            workspaces: {where: {deletedAt: null}, select: {id: true, name: true}, orderBy: {createdAt: 'asc'}},
        },
    },
} satisfies Prisma.TenantPlanPurchaseInclude;

type PurchaseRow = Prisma.TenantPlanPurchaseGetPayload<{ include: typeof PURCHASE_INCLUDE }>;

// ประวัติของ owner — select เฉพาะ field ที่ owner ควรเห็น ไม่ดึงข้อมูลภายใน (slip, ผู้ตรวจ, ผู้ส่ง) ขึ้นมาเลย
const HISTORY_SELECT = {
    id: true,
    orderNo: true,
    expiresAt: true,
    kind: true,
    amount: true,
    creditAmount: true,
    billingPeriodDays: true,
    status: true,
    rejectReason: true,
    createdAt: true,
    reviewedAt: true,
    canceledAt: true,
    plan: {select: {name: true}},
    fromPlan: {select: {name: true}},
} satisfies Prisma.TenantPlanPurchaseSelect;

export class TenantPrismaRepository implements ITenantRepository {
    // ใช้สำหรับเชื่อมกับ Prisma Client
    constructor(private readonly client: PrismaClientLike) {
    }

    /**
     * บันทึกข้อมูล Tenant ใหม่ — สร้าง Entity ภายในเพื่อรัน business validation ก่อนบันทึก
     * แล้วคืนเฉพาะ shape ที่ผู้เรียกใช้ (ไม่คืน Entity ออกไปข้ามขอบเขต domain)
     */
    public async create(props: {
        name: string;
        planId: string;
        status?: TenantStatusValue;
        trialEndsAt?: Date | null;
    }): Promise<{ id: string } | null> {
        const tenant = TenantEntity.create(props);
        const dataToSave = this.toPersistence(tenant);
        const createTenant = await this.client.tenant.create({
            data: dataToSave,
        });
        if (!createTenant) return null;
        return {id: createTenant.id};
    }

    public async updatePlan(tenantId: string, props: {
        planId: string;
        status: TenantStatusValue;
        currentPeriodEnd: Date | null;
    }): Promise<{ id: string } | null> {
        const existing = await this.client.tenant.findFirst({
            where: {id: tenantId, deletedAt: null},
        });
        if (!existing) return null;
        const updated = await this.client.tenant.update({
            where: {id: tenantId},
            data: {
                planId: props.planId,
                status: props.status,
                currentPeriodEnd: props.currentPeriodEnd,
                // BR-14 — แผนที่แอดมินตั้งให้ไม่มีราคาที่จ่าย ไม่มีอะไรให้ล็อก
                planPrice: null,
            },
        });
        return {id: updated.id};
    }

    public async findFeatureLimitContextByWorkSpaceId(workSpaceId: string, featureKey: string): Promise<TenantFeatureLimitContext | null> {
        const workSpace = await this.client.workSpaces.findUnique({
            where: {id: workSpaceId},
            select: {
                tenant: {
                    select: {
                        status: true,
                        trialEndsAt: true,
                        currentPeriodEnd: true,
                        tenantFeatureOverrides: {
                            where: {featureKey, deletedAt: null},
                            select: {allowed: true, value: true},
                        },
                        plan: {
                            select: {
                                featureLimits: {
                                    where: {featureKey, deletedAt: null},
                                    select: {value: true},
                                },
                            },
                        },
                    },
                },
            },
        });
        if (!workSpace?.tenant) return null;
        const {tenant} = workSpace;
        const override = tenant.tenantFeatureOverrides[0] ?? null;
        const planLimit = tenant.plan.featureLimits[0] ?? null;
        return {
            status: tenant.status,
            trialEndsAt: tenant.trialEndsAt,
            currentPeriodEnd: tenant.currentPeriodEnd,
            overrideAllowed: override ? override.allowed : null,
            overrideValue: override ? override.value : null,
            planLimitValue: planLimit ? planLimit.value : null,
        };
    }

    public async findPlanLimitsForTenant(tenantId: string, planId: string): Promise<PlanLimits> {
        const featureKey = {in: Object.values(QUOTA_FEATURE_KEYS)};
        const [planLimits, overrides] = await Promise.all([
            this.client.featureLimit.findMany({where: {planId, featureKey, deletedAt: null}, select: {featureKey: true, value: true}}),
            this.client.tenantFeatureOverride.findMany({where: {tenantId, featureKey, deletedAt: null}, select: {featureKey: true, value: true}}),
        ]);
        // override ที่มีค่ามาก่อนโควตาแผน — กติกาเดียวกับ TenantLimitEvaluationService
        const limitOf = (key: string) =>
            overrides.find((row) => row.featureKey === key)?.value ?? planLimits.find((row) => row.featureKey === key)?.value ?? null;
        return {
            rooms: limitOf(QUOTA_FEATURE_KEYS.rooms),
            workspaces: limitOf(QUOTA_FEATURE_KEYS.workspaces),
            users: limitOf(QUOTA_FEATURE_KEYS.users),
        };
    }

    public async countTenantsOnPlan(planId: string, excludeTenantId: string): Promise<number> {
        return this.client.tenant.count({where: {planId, deletedAt: null, id: {not: excludeTenantId}}});
    }

    public async findPlanById(planId: string): Promise<{
        id: string; price: number; billingPeriodDays: number; isPurchasable: boolean;
    } | null> {
        const plan = await this.client.plan.findFirst({where: {id: planId, deletedAt: null}});
        if (!plan) return null;
        return {
            id: plan.id,
            price: plan.price.toNumber(),
            billingPeriodDays: plan.billingPeriodDays,
            isPurchasable: plan.isPurchasable,
        };
    }

    public async createPlanOrder(workSpaceId: string, props: {
        planId: string; amount: number; listPrice: number; billingPeriodDays: number; actorId: string;
        kind: PlanChangeKind; creditAmount: number; fromPlanId: string | null; fromPeriodEnd: Date | null; expiresAt: Date;
    }, now: Date): Promise<{ id: string; tenantId: string; orderNo: string } | 'OPEN_EXISTS' | null> {
        const workSpace = await this.client.workSpaces.findUnique({
            where: {id: workSpaceId},
            select: {tenantId: true},
        });
        if (!workSpace) return null;
        const {tenantId} = workSpace;

        // "1 ใบค้างต่อบัญชี" แบบ atomic (security review #2): advisory lock ต่อ tenant → ตรวจซ้ำ → สร้าง ใน transaction เดียว
        // คำขอพร้อมกันของ tenant เดียวกันต่อคิวกันที่ lock (tenant อื่นไม่กระทบ) — lock ปล่อยเองตอน transaction จบ
        // partial unique index ใช้ไม่ได้เพราะใบที่หมดอายุยังเป็น AWAITING_PAYMENT
        return this.inTransaction(async (tx) => {
            await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(hashtext(${`plan-order:${tenantId}`}))) AS l`;
            if (await this.countOpenPlanPurchases(tx, tenantId, now) > 0) return 'OPEN_EXISTS' as const;
            const order = await tx.tenantPlanPurchase.create({
                data: {
                    tenantId,
                    workSpaceId,
                    planId: props.planId,
                    amount: props.amount,
                    listPrice: props.listPrice,
                    billingPeriodDays: props.billingPeriodDays,
                    actorId: props.actorId,
                    status: 'AWAITING_PAYMENT',
                    kind: props.kind,
                    creditAmount: props.creditAmount,
                    fromPlanId: props.fromPlanId,
                    fromPeriodEnd: props.fromPeriodEnd,
                    expiresAt: props.expiresAt,
                },
                select: {id: true, orderNo: true},
            });
            return {id: order.id, tenantId, orderNo: order.orderNo};
        });
    }

    public async hasOpenPlanPurchase(workSpaceId: string, now: Date): Promise<boolean> {
        const workSpace = await this.client.workSpaces.findUnique({
            where: {id: workSpaceId},
            select: {tenantId: true},
        });
        if (!workSpace) return false;
        return await this.countOpenPlanPurchases(this.client, workSpace.tenantId, now) > 0;
    }

    // ใบ AWAITING_PAYMENT ที่หมดอายุแล้วไม่นับ (Rule J) — expiresAt null = แถวเก่า นับว่ายังเปิดอยู่
    private countOpenPlanPurchases(client: PrismaClientLike, tenantId: string, now: Date): Promise<number> {
        return client.tenantPlanPurchase.count({
            where: {
                tenantId,
                deletedAt: null,
                OR: [
                    {status: 'PENDING'},
                    {status: 'AWAITING_PAYMENT', OR: [{expiresAt: null}, {expiresAt: {gt: now}}]},
                ],
            },
        });
    }

    // repository ที่สร้างด้วย tx ของผู้เรียก (เช่น integration test) อยู่ใน transaction อยู่แล้ว — ใช้ tx นั้นต่อ ไม่เปิดซ้อน
    private inTransaction<T>(fn: (tx: ITransactionClient) => Promise<T>): Promise<T> {
        if ('$transaction' in this.client) {
            return (this.client as PrismaClient).$transaction(fn, {timeout: 15000, maxWait: 10000});
        }
        return fn(this.client);
    }

    public async isPlanPurchaseSlipReferenced(slipPath: string): Promise<boolean> {
        return (await this.client.tenantPlanPurchase.count({where: {slipUrl: slipPath}})) > 0;
    }

    // แบบ batch — 1 query ต่อชุด (job เก็บกวาด A6)
    public async findReferencedPlanPurchaseSlips(slipPaths: string[]): Promise<string[]> {
        if (slipPaths.length === 0) return [];
        const rows = await this.client.tenantPlanPurchase.findMany({
            where: {slipUrl: {in: slipPaths}},
            select: {slipUrl: true},
            distinct: ['slipUrl'],
        });
        return rows.map((row) => row.slipUrl).filter((path): path is string => path !== null);
    }

    // ทุกสถานะ รวมยกเลิก/ลบแล้ว ทุก tenant — สลิปที่เคยใช้ไปแล้วที่ไหนก็ตามต้องเตือน (A5)
    public async findPlanPurchasesBySlipSha256(hashes: string[]): Promise<{ id: string; orderNo: string; slipSha256: string }[]> {
        if (hashes.length === 0) return [];
        const rows = await this.client.tenantPlanPurchase.findMany({
            where: {slipSha256: {in: hashes}},
            select: {id: true, orderNo: true, slipSha256: true},
            orderBy: {createdAt: 'asc'},
        });
        return rows.map((row) => ({id: row.id, orderNo: row.orderNo, slipSha256: row.slipSha256 as string}));
    }

    public async attachPlanPurchaseSlip(purchaseId: string, slip: { slipPath: string; slipBucket: string; note?: string; slipSha256: string }, now: Date): Promise<boolean> {
        // เงื่อนไข status + วันหมดอายุอยู่ใน update เดียว — ยกเลิก/หมดอายุแทรกเข้ามาหลัง orchestrator อ่าน การแนบแพ้
        const attached = await this.client.tenantPlanPurchase.updateMany({
            where: {id: purchaseId, status: 'AWAITING_PAYMENT', deletedAt: null, OR: [{expiresAt: null}, {expiresAt: {gt: now}}]},
            data: {
                status: 'PENDING', slipUrl: slip.slipPath, slipBucket: slip.slipBucket, slipSha256: slip.slipSha256,
                note: slip.note ?? null, slipSubmittedAt: now,
            },
        });
        return attached.count > 0;
    }

    public async findPlanPurchaseById(id: string): Promise<PlanPurchaseRecord | null> {
        const row = await this.client.tenantPlanPurchase.findFirst({
            where: {id, deletedAt: null},
            include: PURCHASE_INCLUDE,
        });
        return row ? this.toPurchaseRecord(row) : null;
    }

    public async listPlanPurchases(query: { status: PlanPurchaseStatusValue; skip: number; take: number }): Promise<{
        items: PlanPurchaseRecord[]; total: number;
    }> {
        const where = {status: query.status, deletedAt: null};
        const [rows, total] = await Promise.all([
            this.client.tenantPlanPurchase.findMany({
                where,
                include: PURCHASE_INCLUDE,
                // คิวรอตรวจเรียงเก่าสุดก่อน (ตรวจตามลำดับที่ส่งมา) ส่วนประวัติเรียงล่าสุดก่อน
                orderBy: {createdAt: query.status === 'PENDING' ? 'asc' : 'desc'},
                skip: query.skip,
                take: query.take,
            }),
            this.client.tenantPlanPurchase.count({where}),
        ]);
        return {items: rows.map((row) => this.toPurchaseRecord(row)), total};
    }

    public async approvePlanPurchase(id: string, reviewerId: string, receipt: PlanReceiptIssueInput): Promise<{ currentPeriodEnd: Date; receiptNo: string } | null | 'PLAN_CHANGED'> {
        return this.inTransaction(async (tx) => {
            const purchase = await tx.tenantPlanPurchase.findFirst({
                where: {id, status: 'PENDING', deletedAt: null},
                select: {tenantId: true, planId: true, billingPeriodDays: true, kind: true, fromPlanId: true, listPrice: true},
            });
            if (!purchase) return null;

            // อ่านแผนปัจจุบัน + วันสิ้นสุดเดิมใน transaction เดียวกับที่เขียน กัน 2 การอนุมัติซ้อนกัน — ถ้าแผนของ tenant ไม่ตรงกับ
            // fromPlanId ที่ snapshot ไว้ตอน submit (มีรายการอื่นถูก approve แซงไปก่อน) ต้อง **ไม่ claim แถวนี้เลย** ปล่อยเป็น
            // PENDING ต่อไปให้ admin ปฏิเสธแทน (ไม่ใช่ claim แล้วค้างเป็น APPROVED โดยไม่ได้ activate tenant จริง)
            const current = await tx.tenant.findUnique({
                where: {id: purchase.tenantId},
                select: {planId: true, currentPeriodEnd: true},
            });
            if (purchase.fromPlanId !== null && current?.planId !== purchase.fromPlanId) {
                return 'PLAN_CHANGED';
            }

            // RENEWAL ต่อท้ายวันสิ้นสุดเดิม (กติกา grace เดิม); NEW/UPGRADE นับรอบใหม่จากวันอนุมัติเสมอ (previousEnd: null
            // บังคับให้ computeNextPeriod เริ่มที่ now) — วันที่จ่ายไว้เดิมถูกหักเป็น creditAmount ไปแล้วตอน submit
            // ดู docs/feature/tenant/plan-change-pricing.md
            const now = new Date();
            const period = computeNextPeriod({
                previousEnd: purchase.kind === 'RENEWAL' ? (current?.currentPeriodEnd ?? null) : null,
                now,
                periodDays: purchase.billingPeriodDays,
            });

            // claim แบบมีเงื่อนไข status — admin 2 คนกดพร้อมกัน คนที่สองได้ count 0 แล้วออกโดยไม่ต่ออายุซ้ำ
            // ช่วงวันที่ที่จ่ายเก็บลงใบพร้อมกัน (ใบเสร็จ/หน้าใบสั่งซื้อแสดงจากค่านี้ — Tenant ถูกเขียนทับทุกครั้งที่ต่ออายุ)
            const claimed = await tx.tenantPlanPurchase.updateMany({
                where: {id, status: 'PENDING', deletedAt: null},
                data: {status: 'APPROVED', reviewedBy: reviewerId, reviewedAt: now, periodStart: period.start, periodEnd: period.end},
            });
            if (claimed.count === 0) return null;

            await tx.tenant.update({
                where: {id: purchase.tenantId},
                // BR-14 — ล็อกราคาที่ซื้อ (ใบต่ออายุที่ยังอยู่ในช่วงผ่อนผันออกด้วยราคาที่ล็อกเดิม จึงล็อกต่อเนื่อง)
                data: {planId: purchase.planId, status: 'ACTIVE', currentPeriodEnd: period.end, planPrice: purchase.listPrice},
            });
            // ใบเสร็จรับเงินออกใน transaction เดียวกัน — ล้มตรงไหน = ไม่อนุมัติ ไม่ต่ออายุ ไม่ใช้เลข docs/feature/tenant/plan-purchase-receipt.md
            const issued = await issuePlanReceiptInTx(tx, id, receipt);
            return {currentPeriodEnd: period.end, receiptNo: issued.receiptNo};
        });
    }

    public async rejectPlanPurchase(id: string, reviewerId: string, reason: string, expiresAt: Date): Promise<boolean> {
        // APP-18: กลับเป็นรอชำระให้แนบสลิปใหม่ได้ — slipUrl เดิมคงไว้เป็นหลักฐาน (แนบใหม่จะเขียนทับ)
        const rejected = await this.client.tenantPlanPurchase.updateMany({
            where: {id, status: 'PENDING', deletedAt: null},
            data: {status: 'AWAITING_PAYMENT', reviewedBy: reviewerId, reviewedAt: new Date(), rejectReason: reason, expiresAt},
        });
        return rejected.count > 0;
    }

    public async findLatestPlanPurchaseByWorkSpaceId(workSpaceId: string): Promise<PlanPurchaseLatest | null> {
        const workSpace = await this.client.workSpaces.findUnique({
            where: {id: workSpaceId},
            select: {tenantId: true},
        });
        if (!workSpace) return null;
        const latest = await this.client.tenantPlanPurchase.findFirst({
            where: {tenantId: workSpace.tenantId, deletedAt: null},
            orderBy: {createdAt: 'desc'},
            select: {id: true, orderNo: true, status: true, expiresAt: true, rejectReason: true, createdAt: true, plan: {select: {name: true}}},
        });
        if (!latest) return null;
        return {
            id: latest.id,
            orderNo: latest.orderNo,
            status: latest.status,
            expiresAt: latest.expiresAt,
            planName: latest.plan.name,
            rejectReason: latest.rejectReason,
            createdAt: latest.createdAt,
        };
    }

    public async findPlanPurchaseByWorkSpaceId(workSpaceId: string, purchaseId: string): Promise<PlanPurchaseRecord | null> {
        // join ผ่าน tenant.workspaces ใน query เดียว — แถวของ tenant อื่นไม่ match จึงได้ null เหมือนไม่มีอยู่
        const row = await this.client.tenantPlanPurchase.findFirst({
            where: {id: purchaseId, deletedAt: null, tenant: {workspaces: {some: {id: workSpaceId}}}},
            include: PURCHASE_INCLUDE,
        });
        return row ? this.toPurchaseRecord(row) : null;
    }

    public async findPlanPurchaseSlipByWorkSpaceId(workSpaceId: string, purchaseId: string): Promise<{ slipPath: string; slipBucket: string } | null> {
        // select แทน include — PURCHASE_INCLUDE แตกเป็น 5 query ต่อกัน (~1 วินาทีกับ DB ระยะไกล) ทั้งที่ต้องการแค่ 2 คอลัมน์
        const row = await this.client.tenantPlanPurchase.findFirst({
            where: {id: purchaseId, deletedAt: null, tenant: {workspaces: {some: {id: workSpaceId}}}},
            select: {slipUrl: true, slipBucket: true},
        });
        return row?.slipUrl ? {slipPath: row.slipUrl, slipBucket: row.slipBucket} : null;
    }

    public async cancelPlanPurchase(purchaseId: string, actorId: string): Promise<boolean> {
        // BR-25 conditional บน AWAITING_PAYMENT — ถ้าแนบสลิปแทรกเข้ามาก่อน การแนบชนะ ยกเลิกได้ count 0
        const canceled = await this.client.tenantPlanPurchase.updateMany({
            where: {id: purchaseId, status: 'AWAITING_PAYMENT', deletedAt: null},
            data: {status: 'CANCELED', canceledBy: actorId, canceledAt: new Date()},
        });
        return canceled.count > 0;
    }

    public async listPlanPurchaseHistoryByWorkSpaceId(workSpaceId: string, query: { skip: number; take: number }): Promise<{
        items: PlanPurchaseHistoryItem[]; total: number;
    }> {
        const workSpace = await this.client.workSpaces.findUnique({
            where: {id: workSpaceId},
            select: {tenantId: true},
        });
        if (!workSpace) return {items: [], total: 0};

        const where = {tenantId: workSpace.tenantId, deletedAt: null};
        const [rows, total] = await Promise.all([
            this.client.tenantPlanPurchase.findMany({
                where,
                select: HISTORY_SELECT,
                orderBy: {createdAt: 'desc'},
                skip: query.skip,
                take: query.take,
            }),
            this.client.tenantPlanPurchase.count({where}),
        ]);
        return {
            items: rows.map((row) => ({
                id: row.id,
                orderNo: row.orderNo,
                expiresAt: row.expiresAt,
                planName: row.plan.name,
                fromPlanName: row.fromPlan?.name ?? null,
                kind: row.kind,
                amount: row.amount.toNumber(),
                creditAmount: row.creditAmount.toNumber(),
                billingPeriodDays: row.billingPeriodDays,
                status: row.status,
                rejectReason: row.rejectReason,
                createdAt: row.createdAt,
                reviewedAt: row.reviewedAt,
                canceledAt: row.canceledAt,
            })),
            total,
        };
    }

    public async listPurchasablePlans(): Promise<TenantPlanSummary[]> {
        const plans = await this.client.plan.findMany({
            where: {isPurchasable: true, deletedAt: null},
            orderBy: {price: 'asc'},
            include: {featureLimits: {where: {deletedAt: null}, select: {featureKey: true, value: true}}},
        });
        return plans.map((plan) => {
            const limitOf = (featureKey: string) => plan.featureLimits.find((limit) => limit.featureKey === featureKey)?.value ?? null;
            return {
                id: plan.id,
                name: plan.name,
                price: plan.price.toNumber(),
                billingPeriodDays: plan.billingPeriodDays,
                limits: {
                    rooms: limitOf(QUOTA_FEATURE_KEYS.rooms),
                    workspaces: limitOf(QUOTA_FEATURE_KEYS.workspaces),
                    users: limitOf(QUOTA_FEATURE_KEYS.users),
                },
            };
        });
    }

    public async findSummaryByWorkSpaceId(workSpaceId: string): Promise<TenantSummary | null> {
        const workSpace = await this.client.workSpaces.findUnique({
            where: {id: workSpaceId},
            select: {
                tenant: {
                    select: {
                        planId: true,
                        status: true,
                        trialEndsAt: true,
                        currentPeriodEnd: true,
                        planPrice: true,
                        plan: {select: {name: true}},
                    },
                },
            },
        });
        if (!workSpace?.tenant) return null;
        const {tenant} = workSpace;
        return {
            planId: tenant.planId,
            planName: tenant.plan.name,
            status: tenant.status,
            trialEndsAt: tenant.trialEndsAt,
            currentPeriodEnd: tenant.currentPeriodEnd,
            planPrice: tenant.planPrice ? tenant.planPrice.toNumber() : null,
        };
    }

    public async findAllowedFeatureKeysByWorkSpaceId(workSpaceId: string): Promise<string[]> {
        const workSpace = await this.client.workSpaces.findUnique({
            where: {id: workSpaceId},
            select: {
                tenant: {
                    select: {
                        plan: {
                            select: {
                                planFeatures: {
                                    where: {deletedAt: null},
                                    select: {featureKey: true},
                                },
                            },
                        },
                        tenantFeatureOverrides: {
                            where: {deletedAt: null},
                            select: {featureKey: true, allowed: true},
                        },
                    },
                },
            },
        });
        if (!workSpace?.tenant) return [];
        const {tenant} = workSpace;
        const allowed = new Set(tenant.plan.planFeatures.map((planFeature) => planFeature.featureKey));
        for (const override of tenant.tenantFeatureOverrides) {
            if (override.allowed) {
                allowed.add(override.featureKey);
            } else {
                allowed.delete(override.featureKey);
            }
        }
        return Array.from(allowed);
    }

    private toPurchaseRecord(row: PurchaseRow): PlanPurchaseRecord {
        return {
            id: row.id,
            orderNo: row.orderNo,
            tenantId: row.tenantId,
            tenantName: row.tenant.name,
            workSpaceId: row.workSpaceId,
            workSpaceNames: row.tenant.workspaces.map((workSpace) => workSpace.name),
            planId: row.planId,
            planName: row.plan.name,
            amount: row.amount.toNumber(),
            listPrice: row.listPrice?.toNumber() ?? null,
            billingPeriodDays: row.billingPeriodDays,
            status: row.status,
            slipPath: row.slipUrl,
            slipBucket: row.slipBucket,
            slipSha256: row.slipSha256,
            note: row.note,
            submitterProfileId: row.actorId,
            createdAt: row.createdAt,
            expiresAt: row.expiresAt,
            slipSubmittedAt: row.slipSubmittedAt,
            reviewedAt: row.reviewedAt,
            rejectReason: row.rejectReason,
            kind: row.kind,
            creditAmount: row.creditAmount.toNumber(),
            fromPlanId: row.fromPlanId,
            fromPlanName: row.fromPlan?.name ?? null,
            fromPeriodEnd: row.fromPeriodEnd,
            workSpaceName: (row.tenant.workspaces.find((workSpace) => workSpace.id === row.workSpaceId) ?? row.tenant.workspaces[0])?.name ?? null,
            periodStart: row.periodStart,
            periodEnd: row.periodEnd,
        };
    }

    /**
     * แปลงข้อมูลจาก Tenant Entity (Domain Layer) เป็น Prisma Model (Persistence Layer)
     */
    private toPersistence(tenantEntity: TenantEntity): Prisma.TenantCreateInput {
        return {
            id: tenantEntity.id,
            name: tenantEntity.name,
            plan: {
                connect: {id: tenantEntity.planId}, // relationship with Plan
            },
            status: tenantEntity.status,
            trialEndsAt: tenantEntity.trialEndsAt,
            currentPeriodEnd: tenantEntity.currentPeriodEnd,
            createdAt: tenantEntity.createdAt,
            updatedAt: tenantEntity.updatedAt,
            deletedAt: tenantEntity.deletedAt,
        };
    }
}
