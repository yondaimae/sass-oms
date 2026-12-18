import {z} from "zod";
import {MessageKeyMap} from "@/messages";

export const WorkSpaceManageCreateSchema = z.object({
    name: z.string().min(3, MessageKeyMap.validate.required),
    description: z.string().optional().nullable(),
    workSpaceId: z.string().optional(), // workspace ปัจจุบันของ actor — ใช้ resolve tenantId, เติมจาก action
    actorId: z.string().optional(),     // เติมจาก action — ใช้ assign เป็น OWNER ของ workspace ใหม่
});
export type WorkSpaceManageCreateCommand = z.infer<typeof WorkSpaceManageCreateSchema>;

export const WorkSpaceManageUpdateSchema = z.object({
    id: z.string().min(1, MessageKeyMap.validate.required),
    name: z.string().min(3, MessageKeyMap.validate.required),
    description: z.string().optional().nullable(),
    workSpaceId: z.string().optional(), // workspace ปัจจุบันของ actor — ใช้ resolve tenantId สำหรับ scope guard
});
export type WorkSpaceManageUpdateCommand = z.infer<typeof WorkSpaceManageUpdateSchema>;

export const WorkSpaceManageDeleteSchema = z.object({
    id: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(), // ใช้ทั้ง resolve tenantId (scope guard) และเช็คว่าไม่ใช่ workspace ที่ active อยู่
});
export type WorkSpaceManageDeleteCommand = z.infer<typeof WorkSpaceManageDeleteSchema>;

// Response ของ workspace-list — ตั้งใจไม่ export field อื่นของ entity ออกไป เหมือน IResponseWorkSpaceProfile เดิม
// isActive มาจากการเทียบ workspace.id กับ workSpaceId ของ actor ปัจจุบัน (คำนวณฝั่ง orchestrator เอง ไม่ใช่ให้
// client เทียบเอง) ใช้เด่นการ์ด "กำลังใช้งาน" ในหน้า /workspaces
export interface IResponseWorkSpaceListItem {
    id: string;
    name: string;
    description?: string | null;
    createdAt: Date;
    isActive: boolean;
    // อยู่ใน tenant อื่น (ถูกเพิ่มเป็นสมาชิกจากหอพักเจ้าอื่น) — สลับได้อย่างเดียว ไม่มีปุ่มจัดการ ดู docs/fix/users/add-member-from-other-tenant.md
    otherTenant: boolean;
}

// canCreateMore มาจาก TenantWorkspaceLimitCheckOrchestrator.execute ตัวเดียวกับที่ WorkSpaceCreateOrchestrator
// ใช้ enforce จริงตอนสร้าง (currentCount = items.length, requestedCount: 1) — เอาไว้ให้ฝั่ง UI (หน้า /workspaces)
// รู้ล่วงหน้าว่าควรเปลี่ยนปุ่ม "ดำเนินการต่อ" เป็น "ดูแผนการใช้งาน" แล้วพาไป /settings/plan แทนการเปิดฟอร์ม
// สร้าง — ไม่ใช่ security boundary (WorkSpaceCreateOrchestrator ยัง enforce จริงเหมือนเดิมถ้ามีคน bypass UI)
export interface IResponseWorkSpaceList {
    items: IResponseWorkSpaceListItem[];
    canCreateMore: boolean;
}
