// contract ฝั่ง tenant — implement โดย ProfilePublicService ของ users domain
// ใช้แสดงว่าใครเป็นคนส่งสลิป (ชื่อ tenant เป็น placeholder 'Default' ที่ signup ตั้งให้ ใช้ระบุตัวลูกค้าไม่ได้)
export interface ProfileContact {
    id: string;
    name: string;
    email: string;
}

export interface IProfileContactRepository {
    findContactsByIds(ids: string[]): Promise<ProfileContact[]>;
}
