// logic ของ prisma/seed-paid-plans.ts แยกเป็น pure function ให้ test ได้ — เทียบแผนที่ซื้อได้ใน DB กับแคตตาล็อก
// (prisma/planCatalog.ts) คืนเฉพาะงานที่ต่าง จึงรันซ้ำได้ (idempotent) ดู docs/feature/ops/seed-paid-plans.md
export interface TargetPlan {
    id: string;
    name: string;
    price: number;
    billingPeriodDays: number;
    isPurchasable: boolean;
}

export interface TargetPlanFeature {
    planId: string;
    featureKey: string;
}

export interface TargetLimit {
    planId: string;
    featureKey: string;
    value: number;
    unit: string;
}

export interface PaidPlanSeedTarget {
    plans: TargetPlan[];
    planFeatures: TargetPlanFeature[];
    limits: TargetLimit[];
}

// สถานะใน DB — deleted = มี deletedAt
export interface PaidPlanSeedState {
    featureKeys: string[]; // Feature ที่ยังไม่ถูกลบ
    plans: (TargetPlan & { deleted: boolean })[];
    planFeatures: (TargetPlanFeature & { deleted: boolean })[];
    limits: (TargetLimit & { deleted: boolean })[];
}

type PlanField = Exclude<keyof TargetPlan, 'id'> | 'deletedAt';

export interface PaidPlanSeedWork {
    plans: { id: string; action: 'create' | 'update'; fields: PlanField[] }[];
    planFeatures: (TargetPlanFeature & { action: 'create' | 'restore' })[];
    limits: {
        planId: string;
        featureKey: string;
        action: 'create' | 'update' | 'restore';
        from: { value: number; unit: string } | null;
        to: { value: number; unit: string };
    }[];
    missingFeatures: string[];
}

const PLAN_FIELDS = ['name', 'price', 'billingPeriodDays', 'isPurchasable'] as const;
const linkKey = (row: { planId: string; featureKey: string }) => `${row.planId}:${row.featureKey}`;

// แตะเฉพาะแผนในแคตตาล็อก (FreeTrial/Reference ไม่อยู่ใน target จึงไม่ถูกแตะ) — Feature ที่ไม่มีรายงานเป็น missing ไม่สร้างเอง
// (Feature ใหม่ต้องมาพร้อม Permission/Menu ตามกฎเหล็กใน CLAUDE.md)
export function planPaidPlanSeed(state: PaidPlanSeedState, target: PaidPlanSeedTarget): PaidPlanSeedWork {
    const plans = new Map(state.plans.map((row) => [row.id, row]));
    const links = new Map(state.planFeatures.map((row) => [linkKey(row), row]));
    const limits = new Map(state.limits.map((row) => [linkKey(row), row]));
    const liveFeatures = new Set(state.featureKeys);

    const work: PaidPlanSeedWork = {plans: [], planFeatures: [], limits: [], missingFeatures: []};

    for (const plan of target.plans) {
        const row = plans.get(plan.id);
        if (!row) {
            work.plans.push({id: plan.id, action: 'create', fields: []});
            continue;
        }
        const fields: PlanField[] = PLAN_FIELDS.filter((field) => row[field] !== plan[field]);
        if (row.deleted) fields.push('deletedAt');
        if (fields.length > 0) work.plans.push({id: plan.id, action: 'update', fields});
    }

    for (const link of target.planFeatures) {
        const row = links.get(linkKey(link));
        if (!row) work.planFeatures.push({...link, action: 'create'});
        else if (row.deleted) work.planFeatures.push({...link, action: 'restore'});
    }

    for (const limit of target.limits) {
        const row = limits.get(linkKey(limit));
        const to = {value: limit.value, unit: limit.unit};
        const base = {planId: limit.planId, featureKey: limit.featureKey, to};
        if (!row) work.limits.push({...base, action: 'create', from: null});
        else if (row.deleted) work.limits.push({...base, action: 'restore', from: {value: row.value, unit: row.unit}});
        else if (row.value !== limit.value || row.unit !== limit.unit) {
            work.limits.push({...base, action: 'update', from: {value: row.value, unit: row.unit}});
        }
    }

    const needed = new Set([...target.planFeatures, ...target.limits].map((row) => row.featureKey));
    work.missingFeatures = [...needed].filter((key) => !liveFeatures.has(key));
    return work;
}

export const paidPlanSeedPending = (work: PaidPlanSeedWork) =>
    work.plans.length + work.planFeatures.length + work.limits.length > 0;

// Feature ที่ไม่มี = fail เสมอ (ไม่เขียนอะไร); ยังมีงานค้าง = fail เฉพาะ --expect-none (ตรวจหลัง apply)
// ดู docs/feature/ops/data-script-runner.md Rule E
export function paidPlanSeedExitCode(work: PaidPlanSeedWork, {expectNone}: { expectNone: boolean }): 0 | 1 {
    if (work.missingFeatures.length > 0) return 1;
    return expectNone && paidPlanSeedPending(work) ? 1 : 0;
}
