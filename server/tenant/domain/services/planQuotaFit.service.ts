import {PlanLimits} from "@/server/tenant/domain/repositories/tenant.repository";

export type QuotaFeature = keyof PlanLimits;

export interface QuotaOverage {
    feature: QuotaFeature;
    current: number;
    limit: number;
}

// S2a — ตัดโควตาห้องออก (docs/feature/bakery/S2a-remove-dorm-business-code.md)
const QUOTA_FEATURES: QuotaFeature[] = ['workspaces', 'users'];

// BR-37: ซื้อแผนที่โควตาต่ำกว่าที่ใช้อยู่ไม่ได้ — คืนทุกโควตาที่เกิน (ว่าง = พอดี/ไม่จำกัด) เพื่อบอกลูกค้าว่าต้องลดอะไร
// ใช้เท่ากับโควตาพอดีถือว่าผ่าน ดู docs/fix/business-rules/phase1-br-fixes.md
export function findQuotaOverages(usage: Record<QuotaFeature, number>, limits: PlanLimits): QuotaOverage[] {
    return QUOTA_FEATURES.flatMap((feature) => {
        const limit = limits[feature];
        return limit !== null && usage[feature] > limit ? [{feature, current: usage[feature], limit}] : [];
    });
}
