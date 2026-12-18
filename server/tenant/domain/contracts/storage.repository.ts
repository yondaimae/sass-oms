export interface StorageSignedUrlResult {
    path: string;
    signedUrl: string | null; // null = sign ไฟล์นี้ไม่สำเร็จ แต่ path อื่นใน batch เดียวกันยัง OK
}

export interface IStorageRepository {
    delete(path: string, bucket: string): Promise<void>;

    createSignedUrl(path: string, bucket: string, expiresIn: number): Promise<string>;

    createSignedUrls(paths: string[], bucket: string, expiresIn: number): Promise<StorageSignedUrlResult[]>;

    // A5/A6 — บันทึกไฟล์ที่อัปโหลดผ่าน server ดู docs/fix/security/slip-upload-abuse.md
    // null = ไม่ได้อัปโหลดผ่าน server (หรือถูกลบไปแล้ว)
    findUploadedObject(path: string, bucket: string): Promise<{ sha256: string; scopeId: string; claimedAt: Date | null } | null>;

    // ยืนยันว่าไฟล์ถูกใช้แล้ว (แนบเข้าใบ) — job เก็บกวาดไม่แตะ
    claimUpload(path: string, bucket: string, now: Date): Promise<boolean>;

    listUnclaimedUploads(bucket: string, before: Date, limit: number): Promise<string[]>;

    // ลบไฟล์ค้าง (ไฟล์ + บันทึก) เฉพาะที่ยังไม่ถูก claim ณ ตอนลบ
    purgeUnclaimedUploads(bucket: string, paths: string[]): Promise<{ deleted: number }>;
}
