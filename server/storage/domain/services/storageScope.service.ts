import {StorageAccessDeniedError} from "@/server/storage/domain/errors/storage.error";
import {
    ALLOWED_STORAGE_BUCKETS,
    ALLOWED_STORAGE_FOLDERS,
    AVATAR_BUCKET,
    AVATAR_FOLDER,
    PAYMENT_METHOD_QR_FOLDER,
    PLAN_PURCHASE_SLIP_FOLDER,
    PLATFORM_SLIP_BUCKET,
    SLIP_BUCKET,
    SLIP_FOLDER,
    WORKSPACE_BUCKET,
    WORKSPACE_LOGO_FOLDER,
} from "@/server/share/constants/storageBuckets";

export interface StorageScopeContext {
    workSpaceId?: string;
    actorId?: string;
}

// bucket avatars ผูกกับ user (Profile.avatarPath) ไม่ใช่ workspace — ทุก bucket อื่น scope ด้วย workSpaceId
export function resolveStorageScopeId(bucket: string, context: StorageScopeContext): string {
    const scopeId = bucket === 'avatars' ? context.actorId : context.workSpaceId;
    if (!scopeId) {
        throw new StorageAccessDeniedError();
    }
    return scopeId;
}

// guard ตอนสร้าง signed URL — ไม่ตรวจ scope ที่นี่ (platform admin ต้อง sign สลิปของ tenant อื่นได้) แต่ไม่ยอม sign
// bucket นอก allow-list เด็ดขาด ownership ของ path ให้ caller แต่ละ domain ตรวจเองด้วย isOwnedStoragePath()
export function assertAllowedBucket(bucket: string): void {
    if (!(ALLOWED_STORAGE_BUCKETS as readonly string[]).includes(bucket)) {
        throw new StorageAccessDeniedError();
    }
}

// folder ต้องอยู่ใน allow-list ของ bucket นั้นแบบ exact match — กัน client ใส่ `payments/<workSpaceId อื่น>` ให้ path
// ไปอยู่ใต้ prefix ของ tenant อื่น (T6)
export function assertAllowedFolder(bucket: string, folder: string): void {
    const folders = (ALLOWED_STORAGE_FOLDERS as Record<string, readonly string[]>)[bucket];
    if (!folders || !folders.includes(folder)) {
        throw new StorageAccessDeniedError();
    }
}

// path ต้องเป็น `${folder}/${scopeId}/<ไฟล์>` — scopeId ต้องอยู่ segment ที่ 2 พอดี และห้ามมี ".."
export function isPathInScope(path: string, scopeId: string): boolean {
    if (path.includes('..')) return false;
    const segments = path.split('/');
    return segments.length >= 3 && segments[1] === scopeId && segments[segments.length - 1] !== '';
}

// permission ที่ต้องมีก่อนอัปโหลดลง folder ของแต่ละ feature — ตรงกับ action ที่ใช้ไฟล์ต่อ (role matrix คงที่จาก seed: role ที่มี add_* มี change_*
// ด้วยเสมอ) — null = self-service ของทุกสมาชิก (avatar: profileUpdateAction ไม่มี permission และ scope ด้วย actorId อยู่แล้ว)
// ดู docs/fix/storage/storage-action-permission.md
export const UPLOAD_PERMISSION_BY_FOLDER: Record<string, Record<string, string | null>> = {
    [AVATAR_BUCKET]: {[AVATAR_FOLDER]: null},
    [WORKSPACE_BUCKET]: {[WORKSPACE_LOGO_FOLDER]: 'change_setting', [PAYMENT_METHOD_QR_FOLDER]: 'change_setting'},
    [SLIP_BUCKET]: {[SLIP_FOLDER]: 'change_billing'},
    [PLATFORM_SLIP_BUCKET]: {[PLAN_PURCHASE_SLIP_FOLDER]: 'purchase_plan'},
};

// undefined = ไม่ต้องมี permission — bucket/folder ที่ไม่รู้จัก throw เสมอ (ไม่ fallback เป็น "ไม่ต้องมี permission"; ใช้ Object.hasOwn
// กัน key ของ prototype เช่น "toString")
export function resolveUploadPermission(bucket: string, folder: string): string | undefined {
    const folders = Object.hasOwn(UPLOAD_PERMISSION_BY_FOLDER, bucket) ? UPLOAD_PERMISSION_BY_FOLDER[bucket] : undefined;
    if (!folders || !Object.hasOwn(folders, folder)) {
        throw new StorageAccessDeniedError();
    }
    return folders[folder] ?? undefined;
}
