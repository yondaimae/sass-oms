import {TenantStatusValue} from "@/server/tenant/domain/entities/tenant.entity";
import {PlanChangeKind} from "@/server/tenant/domain/services/planChangePricing.service";
import {PlanReceiptIssueInput} from "@/server/tenant/domain/repositories/planReceipt.repository";

export interface TenantFeatureLimitContext {
    status: TenantStatusValue;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
    overrideAllowed: boolean | null;
    overrideValue: number | null;
    planLimitValue: number | null;
}

// โควตาของแผนจาก FeatureLimit — null = แผนนี้ไม่มี row ของ feature นั้น = ไม่จำกัด
export interface PlanLimits {
    rooms: number | null;
    workspaces: number | null;
    users: number | null;
}

export interface TenantPlanSummary {
    id: string;
    name: string;
    price: number;
    billingPeriodDays: number;
    limits: PlanLimits;
}

export interface TenantSummary {
    planId: string;
    planName: string;
    status: TenantStatusValue;
    trialEndsAt: Date | null;
    currentPeriodEnd: Date | null;
    // BR-14 — ราคาที่ล็อกของแผนปัจจุบัน (null/ไม่มี = ไม่มีราคาล็อก ใช้ราคาปัจจุบัน)
    planPrice?: number | null;
}

// AWAITING_PAYMENT = ใบสั่งซื้อที่ยังไม่แนบสลิป (APP-18) — REJECTED เหลือแค่ในแถวก่อน APP-18
export type PlanPurchaseStatusValue = 'AWAITING_PAYMENT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELED';

// แถวการซื้อแผนพร้อม context ของ tenant/workspace — ใช้ในหน้า admin, audit metadata และ payload ของ event
export interface PlanPurchaseRecord {
    id: string;
    orderNo: string;
    tenantId: string;
    tenantName: string;
    workSpaceId: string | null; // workspace ที่ owner อยู่ตอน submit (แถวเก่าเป็น null)
    workSpaceNames: string[]; // ทุก workspace ของ tenant
    planId: string;
    planName: string;
    amount: number;
    listPrice: number | null; // ราคาเต็มตอนออกใบ (null = แถวก่อน APP-18)
    billingPeriodDays: number;
    status: PlanPurchaseStatusValue;
    slipPath: string | null; // null = ยังไม่แนบสลิป
    slipBucket: string;
    slipSha256: string | null; // SHA-256 ของสลิปที่แนบ (A5) — null = แถวก่อนมีคอลัมน์ / ยังไม่แนบ
    note: string | null;
    submitterProfileId: string;
    createdAt: Date;
    expiresAt: Date | null; // วันหมดอายุของใบที่ยังไม่แนบสลิป (null = แถวก่อน APP-18)
    slipSubmittedAt: Date | null;
    reviewedAt: Date | null;
    rejectReason: string | null;
    kind: PlanChangeKind; // ซื้อใหม่/ต่ออายุ/อัปเกรด — ดู docs/feature/tenant/plan-change-pricing.md
    creditAmount: number; // ส่วนลดจากวันที่เหลือของแผนเดิม (เฉพาะ UPGRADE, อื่นๆ เป็น 0)
    fromPlanId: string | null; // แผนที่ tenant ใช้อยู่ตอน submit (snapshot) — null สำหรับแถวเก่าก่อนมีคอลัมน์นี้
    fromPlanName: string | null;
    fromPeriodEnd: Date | null; // วันสิ้นสุดรอบเดิมตอน submit (snapshot)
    workSpaceName: string | null; // ชื่อหอที่ออกใบ (workspace ของใบ หรือ workspace แรกของ tenant สำหรับแถวเก่า) — ผู้ซื้อบนใบสั่งซื้อ/ใบเสร็จ
    periodStart: Date | null; // ช่วงวันที่ของแผนที่ใบนี้จ่าย — มีค่าเมื่ออนุมัติหลังมีใบเสร็จ (docs/feature/tenant/plan-purchase-receipt.md)
    periodEnd: Date | null;
}

// สถานะการซื้อล่าสุดของ tenant สำหรับหน้า /settings/plan ของ owner
export interface PlanPurchaseLatest {
    id: string;
    orderNo: string;
    status: PlanPurchaseStatusValue;
    expiresAt: Date | null;
    planName: string;
    rejectReason: string | null;
    createdAt: Date;
}

// แถวประวัติการซื้อของ tenant สำหรับ owner — ตั้งใจไม่มีข้อมูลภายใน (slip path/bucket, ผู้ตรวจ, ผู้ส่ง, ชื่อ tenant)
// ดู docs/feature/tenant/plan-purchase-history-cancel.md (Rule G)
export interface PlanPurchaseHistoryItem {
    id: string;
    orderNo: string;
    expiresAt: Date | null;
    planName: string;
    fromPlanName: string | null;
    kind: PlanChangeKind;
    amount: number;
    creditAmount: number;
    billingPeriodDays: number;
    status: PlanPurchaseStatusValue;
    rejectReason: string | null;
    createdAt: Date;
    reviewedAt: Date | null;
    canceledAt: Date | null;
}

export interface ITenantRepository {
    create(props: {
        name: string;
        planId: string;
        status?: TenantStatusValue;
        trialEndsAt?: Date | null;
    }): Promise<{ id: string } | null>

    updatePlan(tenantId: string, props: {
        planId: string;
        status: TenantStatusValue;
        // null = ไม่มีวันหมดอายุ (แผน internal/Reference) — ดู docs/feature/tenant/paid-plan-expiry.md
        currentPeriodEnd: Date | null;
    }): Promise<{ id: string } | null>

    // ใช้โดย TenantRoomLimitCheckOrchestrator/TenantUserLimitCheckOrchestrator — query เดียวจบ (join
    // workSpaces -> tenant -> tenantFeatureOverrides + plan.featureLimits กรองด้วย featureKey ที่รับเข้ามา
    // (generic ตั้งแต่มี consumer ตัวที่ 2 คือ user_management — ดู
    // docs/feature/users/user-management.md ข้อ 3.1)
    findFeatureLimitContextByWorkSpaceId(workSpaceId: string, featureKey: string): Promise<TenantFeatureLimitContext | null>

    // BR-37 — โควตาที่ tenant จะได้ถ้าอยู่แผน planId: override ของ tenant (ถ้ามีค่า) มาก่อนโควตาแผน
    // (กติกาเดียวกับ TenantLimitEvaluationService) null = ไม่จำกัด
    findPlanLimitsForTenant(tenantId: string, planId: string): Promise<PlanLimits>

    // BR-80 — จำนวน tenant ที่ใช้แผนนี้อยู่ ไม่นับ excludeTenantId (ตั้งแผนเดิมซ้ำให้ tenant เดิมไม่กินเพดาน)
    countTenantsOnPlan(planId: string, excludeTenantId: string): Promise<number>

    findPlanById(planId: string): Promise<{
        id: string; price: number; billingPeriodDays: number; isPurchasable: boolean;
    } | null>

    // ออกใบสั่งซื้อ = insert แถว AWAITING_PAYMENT (ยังไม่มีสลิป) **ไม่แตะ Tenant** จนกว่า platform admin จะ approve
    // (resolve tenant จาก workSpaceId เอง) — orderNo มาจาก DB — ดู docs/feature/launch/phase1-sales-launch.md § 3
    // ตรวจ "1 ใบค้างต่อบัญชี" ซ้ำแบบ atomic ตอนสร้าง (กันคำขอพร้อมกัน) — มีใบค้างอยู่แล้ว ณ now = 'OPEN_EXISTS' ไม่สร้าง
    createPlanOrder(workSpaceId: string, props: {
        planId: string; amount: number; listPrice: number; billingPeriodDays: number; actorId: string;
        kind: PlanChangeKind; creditAmount: number; fromPlanId: string | null; fromPeriodEnd: Date | null; expiresAt: Date;
    }, now: Date): Promise<{ id: string; tenantId: string; orderNo: string } | 'OPEN_EXISTS' | null>

    // "1 ใบค้างต่อบัญชี" — PENDING เสมอ + AWAITING_PAYMENT ที่ยังไม่หมดอายุ ณ now
    hasOpenPlanPurchase(workSpaceId: string, now: Date): Promise<boolean>

    // AWAITING_PAYMENT ที่ยังไม่หมดอายุ → PENDING แบบมีเงื่อนไขใน update เดียว — คืน false ถ้าแถวเปลี่ยน/หมดอายุไปแล้ว
    attachPlanPurchaseSlip(purchaseId: string, slip: { slipPath: string; slipBucket: string; note?: string; slipSha256: string }, now: Date): Promise<boolean>

    // มีใบไหน (ทุกสถานะ รวมที่ยกเลิก/ลบแล้ว) อ้างถึงไฟล์สลิปนี้ไหม — ไฟล์ที่ถูกอ้างถึงคือหลักฐานการชำระ ห้ามลบตอนแนบไม่สำเร็จ
    isPlanPurchaseSlipReferenced(slipPath: string): Promise<boolean>

    // แบบ batch ของ isPlanPurchaseSlipReferenced — คืน path ที่มีใบอ้างถึง (job เก็บกวาดไฟล์ค้าง A6)
    findReferencedPlanPurchaseSlips(slipPaths: string[]): Promise<string[]>

    // ใบทุกสถานะ (รวมยกเลิก/ลบแล้ว ทุก tenant) ที่แนบสลิป hash เหล่านี้ — เตือนสลิปซ้ำ (A5)
    findPlanPurchasesBySlipSha256(hashes: string[]): Promise<{ id: string; orderNo: string; slipSha256: string }[]>

    findPlanPurchaseById(id: string): Promise<PlanPurchaseRecord | null>

    listPlanPurchases(query: { status: PlanPurchaseStatusValue; skip: number; take: number }): Promise<{
        items: PlanPurchaseRecord[]; total: number;
    }>

    // ธุรกรรมเดียว: claim แถว PENDING → APPROVED (conditional — 2 admin กดพร้อมกันสำเร็จได้ครั้งเดียว) + activate Tenant
    // ด้วยกติกาวันที่ตาม kind (RENEWAL ต่อท้ายวันเดิม, NEW/UPGRADE นับจากวันอนุมัติ) — คืน null ถ้าแถวไม่ใช่ PENDING แล้ว,
    // คืน 'PLAN_CHANGED' ถ้าแผนของ tenant ไม่ตรงกับ fromPlanId ที่ snapshot ไว้ตอน submit (มีรายการอื่นถูก approve ไปก่อนแล้ว)
    // เก็บช่วงวันที่ที่จ่ายลงใบ + ออกใบเสร็จรับเงิน (เลขถัดไปจาก counter) ใน transaction เดียวกัน — ไม่อนุมัติ = ไม่มีใบเสร็จ ไม่ใช้เลข
    // ดู docs/feature/tenant/plan-purchase-receipt.md
    approvePlanPurchase(id: string, reviewerId: string, receipt: PlanReceiptIssueInput): Promise<{ currentPeriodEnd: Date; receiptNo: string } | null | 'PLAN_CHANGED'>

    // PENDING → AWAITING_PAYMENT พร้อมเหตุผล + วันหมดอายุใหม่ (D3) ให้ลูกค้าแนบสลิปใหม่ได้ ไม่แตะ Tenant และไม่ลบไฟล์สลิปเดิม
    // คืน false ถ้าแถวไม่ใช่ PENDING แล้ว
    rejectPlanPurchase(id: string, reviewerId: string, reason: string, expiresAt: Date): Promise<boolean>

    findLatestPlanPurchaseByWorkSpaceId(workSpaceId: string): Promise<PlanPurchaseLatest | null>

    // tenant-scoped — คืน null ถ้าไม่มีแถวนี้หรือเป็นของ tenant อื่น (resolve tenant จาก workSpaceId ของ session เสมอ)
    findPlanPurchaseByWorkSpaceId(workSpaceId: string, purchaseId: string): Promise<PlanPurchaseRecord | null>

    // เปิดดูสลิป — tenant-scoped เหมือนข้างบน แต่อ่านแค่ตำแหน่งไฟล์ใน query เดียว (ไม่ include plan/tenant/workspaces)
    // null ทั้งกรณีไม่มีแถวและแถวที่ยังไม่แนบสลิป
    findPlanPurchaseSlipByWorkSpaceId(workSpaceId: string, purchaseId: string): Promise<{ slipPath: string; slipBucket: string } | null>

    // BR-25: AWAITING_PAYMENT → CANCELED แบบมีเงื่อนไข status (แข่งกับแนบสลิป/หมดอายุ ได้ผู้ชนะคนเดียว) ไม่แตะ Tenant
    // — คืน false ถ้าแถวไม่ใช่ AWAITING_PAYMENT แล้ว (แนบสลิปแล้วต้องรอแอดมินตรวจ ยกเลิกเองไม่ได้)
    cancelPlanPurchase(purchaseId: string, actorId: string): Promise<boolean>

    listPlanPurchaseHistoryByWorkSpaceId(workSpaceId: string, query: { skip: number; take: number }): Promise<{
        items: PlanPurchaseHistoryItem[]; total: number;
    }>

    listPurchasablePlans(): Promise<TenantPlanSummary[]>

    findSummaryByWorkSpaceId(workSpaceId: string): Promise<TenantSummary | null>

    // ใช้โดย MenuListOrchestrator — คืน featureKey ทั้งหมดที่ tenant ของ workSpaceId นี้เข้าถึงได้จริง
    // (plan.planFeatures ∪ tenantFeatureOverrides(allowed=true)) ลบ tenantFeatureOverrides(allowed=false)
    findAllowedFeatureKeysByWorkSpaceId(workSpaceId: string): Promise<string[]>
}
