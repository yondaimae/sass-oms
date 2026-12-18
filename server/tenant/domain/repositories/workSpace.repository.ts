import {WorkSpaceEntity} from "@/server/tenant/domain/entities/workSpace.entity";

export interface IWorkSpaceRepository {
    create(props: { name: string; description?: string | null; tenantId: string }): Promise<{ id: string } | null>

    findByTenantId(id: string): Promise<WorkSpaceEntity | null>

    findById(id: string): Promise<WorkSpaceEntity | null>

    // tenant ของ workspace (ไม่เปลี่ยนตลอดอายุ workspace) — authorization ใช้ทุก request จึง cache ใน infrastructure
    findTenantIdById(id: string): Promise<string | null>

    update(workSpace: WorkSpaceEntity): Promise<WorkSpaceEntity | null>

    // list ทุก workspace ที่ยังไม่ถูกลบของ tenant นี้ — ใช้โดยหน้า /workspaces
    listByTenantId(tenantId: string): Promise<WorkSpaceEntity[]>

    // นับ workspace ที่ยังไม่ถูกลบของ tenant นี้ — ใช้เช็ค plan limit ตอนสร้าง workspace ใหม่
    countByTenantId(tenantId: string): Promise<number>

    // workspace ที่ยังไม่ถูกลบตาม id (ข้าม tenant ได้) ครั้งเดียว — รายการ "หอพักของฉัน" ดู docs/fix/users/add-member-from-other-tenant.md
    findManyByIds(ids: string[]): Promise<WorkSpaceEntity[]>

    // soft delete — ตั้ง deletedAt = now() ไม่ลบแถวจริง
    softDelete(id: string): Promise<void>
}
