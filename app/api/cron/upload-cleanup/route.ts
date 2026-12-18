import {cronRoute} from "@/server/share/libs/cronRoute";
import {tenantPlanSlipCleanupContainer} from "@/server/tenant/di/tenantPlanSlipCleanup.container";
import {storageContainer} from "@/server/storage/di/storage.container";

// A6 — ลบสลิปค่าแผนที่อัปโหลดแล้วไม่ได้แนบเกิน 24 ชม. แล้วลบบันทึกการอัปโหลดที่เก่าเกิน 7 วัน (เกิน window ของ rate limit)
// ลำดับสำคัญ: เก็บกวาดก่อน — บันทึกของไฟล์ค้างใช้ระบุไฟล์ที่จะลบ ดู docs/fix/security/slip-upload-abuse.md
export const dynamic = 'force-dynamic';

export const GET = cronRoute(async (now, traceId, audit) => ({
    planSlips: await tenantPlanSlipCleanupContainer().tenantPlanSlipCleanupRunUseCase.handle({now}, traceId, audit),
    uploadRecords: await storageContainer().storageObjectPruneUseCase.handle({now}, traceId, audit),
}));
