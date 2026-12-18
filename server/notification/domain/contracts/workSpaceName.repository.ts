// contract ฝั่ง notification — ชื่อหอพักสำหรับอีเมลแจ้งคนที่ถูกเพิ่มเข้าหอพัก — implement โดย WorkSpacePublicService ของ tenant
// ดู docs/fix/users/add-member-from-other-tenant.md
export interface IWorkSpaceNameRepository {
    findNameById(workSpaceId: string): Promise<string | null>;
}
