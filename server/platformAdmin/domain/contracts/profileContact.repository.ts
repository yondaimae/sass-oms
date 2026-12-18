// contract ฝั่ง platformAdmin — implement โดย ProfilePublicService ของ users domain (ชื่อถอดรหัสแล้ว)
// ใช้ส่งการแจ้งเตือนถึง platform admin — ดู docs/fix/architecture/phase6-boundary-closeout.md
export interface ProfileContact {
    id: string;
    name: string;
    email: string;
}

export interface IProfileContactRepository {
    findContactsByIds(ids: string[]): Promise<ProfileContact[]>;
}
