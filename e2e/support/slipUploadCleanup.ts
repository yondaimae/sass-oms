// E2E ที่อัปโหลดสลิปใช้โควตาจริงของบัญชี E2E (A6: limit ต่อผู้ใช้ต่อ bucket ใน 60 นาที) — ถ้าไม่คืน รันซ้ำเกินโควตาแล้วล้มแบบไม่บอกสาเหตุ
// (เคยเกิดจริง: spec ซื้อแผนล้มรอบที่ 6 ใน 1 ชม.) ไฟล์นี้เป็น pure function ล้วน — ส่วนที่แตะ DB/storage อยู่ใน slipUploads.ts
// ดู docs/fix/billing/plan-purchase-slip-upload.md (Q3)
import {MAX_UPLOADS_PER_WINDOW_BY_BUCKET, UPLOAD_LIMIT_WINDOW_MINUTES} from "@/server/storage/domain/services/storageUploadLimit.service";

export interface UploadRow {
    id: string;
    path: string;
    bucket: string;
    actorId: string | null;
    createdAt: Date;
}

export interface RunUploadScope {
    actorId: string;     // profile ของ E2E_EMAIL
    bucket: string;
    folder: string;      // path = `${folder}/${workSpaceId}/<ไฟล์>` (StorageSupabaseRepository.upload)
    workSpaceId: string;
    preRunIds: readonly string[]; // id ของแถวที่มีอยู่แล้วก่อนรอบนี้ — ไม่แตะเด็ดขาด
    runStartedAt: Date;
}

// แถวที่รอบนี้สร้าง: ต้องตรงทุกข้อ (บัญชี, bucket, folder+workspace, ไม่อยู่ใน snapshot ก่อนรอบ, สร้างหลังเริ่มรอบ)
export function selectRunSlipUploads(rows: readonly UploadRow[], scope: RunUploadScope): UploadRow[] {
    const prefix = `${scope.folder}/${scope.workSpaceId}/`;
    const preRun = new Set(scope.preRunIds);
    return rows.filter((row) =>
        row.actorId === scope.actorId
        && row.bucket === scope.bucket
        && row.path.startsWith(prefix)
        && !preRun.has(row.id)
        && row.createdAt.getTime() >= scope.runStartedAt.getTime());
}

// ด่านสุดท้ายก่อนลบ — ผิดข้อใดข้อหนึ่ง = throw และผู้เรียกไม่ลบอะไรเลย (เช่น มีคนใช้บัญชี E2E อัปโหลดเองระหว่างรัน)
export function assertCleanupScope(selected: readonly UploadRow[], {actorId, maxUploads}: { actorId: string; maxUploads: number }): void {
    const foreign = selected.find((row) => row.actorId !== actorId);
    if (foreign) {
        throw new Error(`refusing to clean up uploads: row ${foreign.id} belongs to ${foreign.actorId}, not the E2E account ${actorId}`);
    }
    if (selected.length > maxUploads) {
        throw new Error(`refusing to clean up uploads: ${selected.length} rows match this run but the spec uploads max ${maxUploads}`);
    }
}

// fail fast ก่อนแตะข้อมูล — ใช้ limit/window ตัวเดียวกับ server (ไม่ copy ตัวเลข)
export function assertSlipUploadBudget({bucket, recentUploads, needed, oldestAt, now}: {
    bucket: string;
    recentUploads: number;
    needed: number;
    oldestAt: Date | null; // อัปโหลดเก่าสุดที่ยังนับอยู่ใน window
    now: Date;
}): void {
    const max = MAX_UPLOADS_PER_WINDOW_BY_BUCKET[bucket];
    if (max === undefined) throw new Error(`bucket ${bucket} has no upload limit — uploads to it are always refused`);
    if (recentUploads + needed <= max) return;
    const freeAt = new Date((oldestAt ?? now).getTime() + UPLOAD_LIMIT_WINDOW_MINUTES * 60_000);
    throw new Error(
        `บัญชี E2E อัปโหลด ${bucket} ไปแล้ว ${recentUploads}/${max} ใน ${UPLOAD_LIMIT_WINDOW_MINUTES} นาที แต่ spec ต้องใช้อีก ${needed} ครั้ง — `
        + `รันได้อีกครั้งหลัง ${freeAt.toISOString().slice(11, 16)} UTC (now ${now.toISOString().slice(11, 16)} UTC)`,
    );
}
