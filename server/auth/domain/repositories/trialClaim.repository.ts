// C2 — สิทธิ์ Free Trial ที่ใช้แล้ว (auth เป็นเจ้าของทั้งหมด ไม่มี domain อื่นใช้) ดู docs/feature/auth/email-confirmation-and-trial-block.md
export interface ITrialClaimRepository {
    exists(keyHash: string): Promise<boolean>;

    // true = จองสำเร็จ (คนแรก), false = มีคนจองไปแล้ว — ห้าม throw เมื่อชนกัน
    claim(keyHash: string): Promise<boolean>;
}
