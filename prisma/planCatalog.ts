// แหล่งเดียวของ Feature + แผนที่ซื้อได้ (ราคา/โควตา) — ใช้ทั้ง prisma/seed.ts (DB ใหม่) และ
// prisma/seed-tenant-plans-phase1.ts (DB ที่ seed ไปแล้ว) กันตัวเลขกระจายหลายที่ — ดู
// docs/feature/launch/phase1-sales-launch.md § 4 (APP-03)
// FreeTrial ไม่อยู่ที่นี่ (ไม่ใช่แผนที่ซื้อได้) ยังอยู่ใน seed.ts — Reference อยู่ท้ายไฟล์ (BR-80)
import type {Prisma} from "@/server/share/libs/prisma";

export const FEATURES: Prisma.FeatureCreateManyInput[] = [
    {key: 'dashboard_management', name: 'Dashboard Management', description: 'Can manage dashboard'},
    {key: 'user_management', name: 'User Management', description: 'Can manage user'},
    {key: 'setting_management', name: 'Setting Management', description: 'Can manage setting'},
    {key: 'room_management', name: 'Room Management', description: 'Can manage rooms'},
    {key: 'meter_management', name: 'Meter Management', description: 'Can manage meter records'},
    {key: 'billing_management', name: 'Billing Management', description: 'Can manage billing cycles and invoices'},
    {key: 'workspace_management', name: 'Workspace Management', description: 'Can manage workspaces'},
];

interface PaidPlan {
    id: string;
    name: string;
    // บาท ต่อ billingPeriodDays — ปรับ 6 พ.ย. 2569 (charm pricing) แถวเดิมใน DB อัปเดตด้วย prisma/update-plan-prices-2026-11.ts
    // ดู docs/feature/tenant/plan-price-charm-2026-11.md
    price: number;
    billingPeriodDays: number;
    rooms: number;
    workspaces: number;
    users: number; // นับรวมทุก workspace ของ tenant (docs/feature/users/user-management.md ข้อ 4)
}

// เรียงตามราคา — Pro 100 ห้อง = เพดานสร้างรอบบิลครั้งละ 100 ห้อง (MAX_ROOMS_PER_GENERATION)
export const PAID_PLANS: PaidPlan[] = [
    {id: 'Basic', name: 'Basic', price: 99, billingPeriodDays: 30, rooms: 10, workspaces: 1, users: 3},
    {id: 'Starter', name: 'Starter', price: 199, billingPeriodDays: 30, rooms: 20, workspaces: 1, users: 3},
    {id: 'Growth', name: 'Growth', price: 499, billingPeriodDays: 30, rooms: 50, workspaces: 2, users: 5},
    {id: 'Pro', name: 'Pro', price: 899, billingPeriodDays: 30, rooms: 100, workspaces: 5, users: 10},
];

export const paidPlanRows = () => PAID_PLANS.map(({id, name, price, billingPeriodDays}) => ({
    id, name, price, billingPeriodDays, isPurchasable: true,
}));

// แผนเสียเงินได้ทุก feature เสมอ (กฎเหล็กข้อ 2 ใน CLAUDE.md — ลืม = ลูกค้าจ่ายเงินแล้วเมนูหาย)
export const paidPlanFeatureRows = () => PAID_PLANS.flatMap(({id}) =>
    FEATURES.map(({key}) => ({planId: id, featureKey: key})));

export const paidPlanLimitRows = () => PAID_PLANS.flatMap((plan) => [
    {planId: plan.id, featureKey: 'room_management', value: plan.rooms, unit: 'room'},
    {planId: plan.id, featureKey: 'workspace_management', value: plan.workspaces, unit: 'workspace'},
    {planId: plan.id, featureKey: 'user_management', value: plan.users, unit: 'user'},
]);

// BR-80 — แผนหอตัวอย่าง (ให้ฟรีแลกการเป็น reference): ไม่เปิดขาย, รอบ 12 เดือนมีวันหมดอายุ, จำกัด 10 หอทั้งระบบ
// (เพดานบังคับที่ TenantPlanUpdateOrchestrator) ดู docs/fix/business-rules/phase1-br-fixes.md
export const REFERENCE_PLAN = {id: 'Reference', name: 'Reference', billingPeriodDays: 365, rooms: 100, workspaces: 5, users: 10};

export const referencePlanRow = () => ({
    id: REFERENCE_PLAN.id, name: REFERENCE_PLAN.name, price: 0, billingPeriodDays: REFERENCE_PLAN.billingPeriodDays, isPurchasable: false,
});

export const referencePlanLimitRows = () => [
    {planId: REFERENCE_PLAN.id, featureKey: 'room_management', value: REFERENCE_PLAN.rooms, unit: 'room'},
    {planId: REFERENCE_PLAN.id, featureKey: 'workspace_management', value: REFERENCE_PLAN.workspaces, unit: 'workspace'},
    {planId: REFERENCE_PLAN.id, featureKey: 'user_management', value: REFERENCE_PLAN.users, unit: 'user'},
];
