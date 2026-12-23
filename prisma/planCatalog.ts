// แหล่งเดียวของ Feature + แผนที่ซื้อได้ (ราคา/โควตา) — ใช้ทั้ง prisma/seedCatalog.ts (DB ใหม่) และ
// prisma/seed-paid-plans.ts (DB ที่ seed ไปแล้ว) กันตัวเลขกระจายหลายที่ — ดู
// docs/feature/launch/phase1-sales-launch.md § 4 (APP-03)
// FreeTrial ไม่อยู่ที่นี่ (ไม่ใช่แผนที่ซื้อได้) อยู่ใน seedCatalog.ts — Reference อยู่ท้ายไฟล์ (BR-80)
import type {Prisma} from "@/server/share/libs/prisma";

// S2b — ตัด feature ของหอ (dashboard/room/meter/billing) ออก (docs/feature/bakery/S2b-schema-baseline-seed.md)
// feature ใหม่ของร้าน (สินค้า/ออเดอร์ …) เพิ่มทีละชิ้นพร้อมชุดสิทธิ์ครบตาม CLAUDE.md "Dynamic Menu" ข้อ 1–8
export const FEATURES: Prisma.FeatureCreateManyInput[] = [
    {key: 'user_management', name: 'User Management', description: 'Can manage user'},
    {key: 'setting_management', name: 'Setting Management', description: 'Can manage setting'},
    {key: 'workspace_management', name: 'Workspace Management', description: 'Can manage workspaces'},
    // B2 — สินค้า (แป้ง) + ตัวเลือก (ไส้) ของร้าน (docs/feature/bakery/B2-products-attributes.md)
    {key: 'product_management', name: 'Product Management', description: 'Can manage products and options'},
    // B3 — แพ็ก + สูตร ของร้าน — 1 เมนู = 1 feature (docs/feature/bakery/B3-pack-types-presets.md)
    {key: 'pack_type_management', name: 'Pack Type Management', description: 'Can manage pack types'},
    {key: 'preset_management', name: 'Preset Management', description: 'Can manage presets'},
    // B4 — กรอกออเดอร์ (แท็บ 1) — docs/feature/bakery/B4-order-entry.md
    {key: 'order_management', name: 'Order Management', description: 'Can manage orders'},
    // B5 — แท็บ "ทำ" (สรุปยอดที่ต้องทำของวัน) — docs/feature/bakery/B5-production-tab.md
    {key: 'production_management', name: 'Production', description: 'Can view production summary'},
    // B6 — แท็บ "แพ็ก" + กด "เสร็จแล้ว" — docs/feature/bakery/B6-packing-tab.md
    {key: 'packing_management', name: 'Packing', description: 'Can view packing list and mark orders done'},
];

interface PaidPlan {
    id: string;
    name: string;
    // บาท ต่อ billingPeriodDays — ปรับ 6 พ.ย. 2569 (charm pricing) ดู docs/feature/tenant/plan-price-charm-2026-11.md
    price: number;
    billingPeriodDays: number;
    workspaces: number;
    users: number; // นับรวมทุก workspace ของ tenant (docs/feature/users/user-management.md ข้อ 4)
}

// เรียงตามราคา — S2a ตัดโควตาห้อง (room_management) ออก (docs/feature/bakery/S2a-remove-dorm-business-code.md)
export const PAID_PLANS: PaidPlan[] = [
    {id: 'Basic', name: 'Basic', price: 99, billingPeriodDays: 30, workspaces: 1, users: 3},
    {id: 'Starter', name: 'Starter', price: 199, billingPeriodDays: 30, workspaces: 1, users: 3},
    {id: 'Growth', name: 'Growth', price: 499, billingPeriodDays: 30, workspaces: 2, users: 5},
    {id: 'Pro', name: 'Pro', price: 899, billingPeriodDays: 30, workspaces: 5, users: 10},
];

export const paidPlanRows = () => PAID_PLANS.map(({id, name, price, billingPeriodDays}) => ({
    id, name, price, billingPeriodDays, isPurchasable: true,
}));

// แผนเสียเงินได้ทุก feature เสมอ (กฎเหล็กข้อ 2 ใน CLAUDE.md — ลืม = ลูกค้าจ่ายเงินแล้วเมนูหาย)
export const paidPlanFeatureRows = () => PAID_PLANS.flatMap(({id}) =>
    FEATURES.map(({key}) => ({planId: id, featureKey: key})));

export const paidPlanLimitRows = () => PAID_PLANS.flatMap((plan) => [
    {planId: plan.id, featureKey: 'workspace_management', value: plan.workspaces, unit: 'workspace'},
    {planId: plan.id, featureKey: 'user_management', value: plan.users, unit: 'user'},
]);

// BR-80 — แผนหอตัวอย่าง (ให้ฟรีแลกการเป็น reference): ไม่เปิดขาย, รอบ 12 เดือนมีวันหมดอายุ, จำกัด 10 หอทั้งระบบ
// (เพดานบังคับที่ TenantPlanUpdateOrchestrator) ดู docs/fix/business-rules/phase1-br-fixes.md
export const REFERENCE_PLAN = {id: 'Reference', name: 'Reference', billingPeriodDays: 365, workspaces: 5, users: 10};

export const referencePlanRow = () => ({
    id: REFERENCE_PLAN.id, name: REFERENCE_PLAN.name, price: 0, billingPeriodDays: REFERENCE_PLAN.billingPeriodDays, isPurchasable: false,
});

export const referencePlanLimitRows = () => [
    {planId: REFERENCE_PLAN.id, featureKey: 'workspace_management', value: REFERENCE_PLAN.workspaces, unit: 'workspace'},
    {planId: REFERENCE_PLAN.id, featureKey: 'user_management', value: REFERENCE_PLAN.users, unit: 'user'},
];
