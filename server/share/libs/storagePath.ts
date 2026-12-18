// path ที่ StorageSupabaseRepository.upload() สร้างคือ `${folder}/${scopeId}/<ไฟล์>` เสมอ — ใช้ตรวจว่า path ที่ client
// ส่งกลับมาเป็นไฟล์ของเจ้าของจริงก่อนบันทึก/สร้าง signed URL (กันส่ง path ของ tenant/user อื่นเข้ามา) ดู
// docs/fix/storage/storage-path-ownership.md
export function isOwnedStoragePath(path: string, folder: string, scopeId: string): boolean {
    if (!path || !folder || !scopeId || path.includes('..')) return false;
    const prefix = `${folder}/${scopeId}/`;
    return path.startsWith(prefix) && path.length > prefix.length;
}
