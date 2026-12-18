// บันทึกไฟล์ที่อัปโหลดผ่าน server (ตาราง StorageObject) — ใช้นับ rate limit, เก็บ SHA-256 ให้ domain อื่นเทียบไฟล์ซ้ำ และหาไฟล์ที่
// อัปโหลดแล้วไม่ถูกใช้ ดู docs/fix/security/slip-upload-abuse.md
// ต้องผูกกับ client ระดับบนเสมอ (ไม่ใช่ tx ของผู้เรียก) — การอัปโหลดไม่อยู่ใน unit of work ของใคร
export interface StorageObjectRecord {
    path: string;
    bucket: string;
    scopeId: string;
    actorId: string | null;
    sha256: string;
    size: number;
    mimeType: string;
    createdAt: Date;
    claimedAt: Date | null;
}

export interface IStorageObjectRepository {
    record(object: Omit<StorageObjectRecord, 'createdAt' | 'claimedAt'>): Promise<void>;

    countByActorSince(actorId: string, bucket: string, since: Date): Promise<number>;

    findByPath(path: string, bucket: string): Promise<StorageObjectRecord | null>;

    // คืน false ถ้าไม่มีแถวนี้ (ไม่ได้อัปโหลดผ่าน server หรือถูกลบไปแล้ว)
    claim(path: string, bucket: string, now: Date): Promise<boolean>;

    // ไฟล์ที่ยังไม่ถูกใช้และอัปโหลดก่อน before — เก่าสุดก่อน
    listUnclaimedBefore(bucket: string, before: Date, limit: number): Promise<string[]>;

    // ลบเฉพาะแถวที่ยังไม่ถูกใช้ของ bucket นี้ — คืน path ที่ลบจริง
    deleteUnclaimed(bucket: string, paths: string[]): Promise<string[]>;

    deleteByPath(path: string, bucket: string): Promise<void>;

    // ลบแถวที่เก่ากว่า before — ยกเว้นแถวที่ยังไม่ถูกใช้ใน keepUnclaimedIn (job เก็บกวาดของ bucket นั้นต้องเห็นแถวก่อน)
    deleteBefore(before: Date, keepUnclaimedIn: readonly string[]): Promise<number>;
}
