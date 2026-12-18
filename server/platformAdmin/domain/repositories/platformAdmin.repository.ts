export interface PlatformAdminContact {
    name: string;
    email: string;
}

export interface IPlatformAdminRepository {
    isPlatformAdmin(profileId: string): Promise<boolean>;

    // profileId ของ admin ที่ active — ชื่อ/อีเมล resolve ผ่าน ProfilePublicService ของ users (phase 6) ใช้แจ้งเตือนเมื่อมีรายการรอตรวจสอบ
    // ดู docs/feature/tenant/plan-purchase-admin-confirmation.md, docs/fix/architecture/phase6-boundary-closeout.md
    listActiveProfileIds(): Promise<string[]>;
}
