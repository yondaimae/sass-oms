import {prisma} from "@/server/share/libs/prisma";
import {supabaseAdmin} from "@/server/share/libs/supabase/admin";
import {UPLOAD_LIMIT_WINDOW_MINUTES} from "@/server/storage/domain/services/storageUploadLimit.service";
import {assertCleanupScope, assertSlipUploadBudget, RunUploadScope, selectRunSlipUploads} from "./slipUploadCleanup";

// ส่วนที่แตะ DB/storage ของการคืนโควตาอัปโหลดของบัญชี E2E — กติกาเลือก/ตรวจอยู่ใน slipUploadCleanup.ts (unit test แล้ว)
// ดู docs/fix/billing/plan-purchase-slip-upload.md (Q3)

export interface SlipUploadRun extends RunUploadScope {
    maxUploads: number; // จำนวนอัปโหลดสูงสุดที่ spec ทำในรอบเดียว — ใช้ทั้ง guard โควตาและด่านก่อนลบ
}

// บัญชี E2E + workspace หลัก (membership เก่าสุด — workspace ที่ session ของ E2E ใช้ ตรงกับ planPurchase.ts/billingWorkspace.ts)
async function resolveE2EAccount(): Promise<{ actorId: string; workSpaceId: string }> {
    const email = process.env.E2E_EMAIL;
    if (!email) throw new Error("E2E_EMAIL must be set in .env");
    const profile = await prisma.profile.findUnique({where: {email}, select: {id: true}});
    if (!profile) throw new Error(`no profile for E2E_EMAIL="${email}"`);
    const membership = await prisma.membership.findFirst({
        where: {profileId: profile.id, deletedAt: null},
        orderBy: {createdAt: "asc"},
        select: {workspaceId: true},
    });
    if (!membership) throw new Error(`no active workspace membership for E2E_EMAIL="${email}"`);
    return {actorId: profile.id, workSpaceId: membership.workspaceId};
}

// ก่อนเริ่ม: ตรวจโควตาพอ (ไม่พอ = throw ก่อนแตะ tenant) แล้วจำ id ที่มีอยู่แล้ว + เวลาเริ่ม ไว้ให้ cleanup แยกของรอบนี้ออก
export async function beginSlipUploadRun({bucket, folder, maxUploads}: { bucket: string; folder: string; maxUploads: number }): Promise<SlipUploadRun> {
    const {actorId, workSpaceId} = await resolveE2EAccount();
    const now = new Date();
    const since = new Date(now.getTime() - UPLOAD_LIMIT_WINDOW_MINUTES * 60_000);
    const recent = await prisma.storageObject.findMany({
        where: {actorId, bucket, createdAt: {gte: since}},
        orderBy: {createdAt: "asc"},
        select: {createdAt: true},
    });
    assertSlipUploadBudget({bucket, recentUploads: recent.length, needed: maxUploads, oldestAt: recent[0]?.createdAt ?? null, now});

    const existing = await prisma.storageObject.findMany({where: {actorId, bucket}, select: {id: true}});
    return {actorId, bucket, folder, workSpaceId, preRunIds: existing.map((row) => row.id), runStartedAt: now, maxUploads};
}

// หลังจบ: ลบไฟล์ + แถว StorageObject ที่รอบนี้สร้างเท่านั้น — ด่าน assertCleanupScope ไม่ผ่าน = throw ไม่ลบอะไรเลย
// คืนจำนวนที่ลบ (spec ใช้ยืนยันว่าโควตากลับเป็นเท่าเดิม)
export async function cleanupSlipUploadRun(run: SlipUploadRun): Promise<number> {
    const rows = await prisma.storageObject.findMany({
        where: {actorId: run.actorId, bucket: run.bucket, createdAt: {gte: run.runStartedAt}},
        select: {id: true, path: true, bucket: true, actorId: true, createdAt: true},
    });
    const selected = selectRunSlipUploads(rows, run);
    assertCleanupScope(selected, {actorId: run.actorId, maxUploads: run.maxUploads});
    if (selected.length === 0) return 0;

    const {error} = await supabaseAdmin.storage.from(run.bucket).remove(selected.map((row) => row.path));
    if (error) throw new Error(`could not delete the run's slip files from ${run.bucket}: ${error.message}`);
    const {count} = await prisma.storageObject.deleteMany({
        where: {id: {in: selected.map((row) => row.id)}, actorId: run.actorId, bucket: run.bucket},
    });
    return count;
}
