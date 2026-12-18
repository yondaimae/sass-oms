import {z} from "zod";
import {MessageKeyMap} from "@/messages";

export const WorkSpaceProfileUpdateSchema = z.object({
    workSpaceId: z.string().optional(),
    name: z.string().min(3, MessageKeyMap.validate.required),
    // ฟอร์ม /settings/information ส่งครบทุก field ของหอพัก (รวม description) ดู
    // docs/fix/tenant/workspace-description-in-settings.md
    description: z.string().optional().nullable(),
    logoPath: z.string().optional().nullable(),
    // ไม่รับ logoBucket จาก client — server กำหนด WORKSPACE_BUCKET เอง (docs/fix/storage/storage-path-ownership.md)
    // ไม่รับ logoUrl จาก client — URL สร้างจาก logoPath ตอนอ่านเท่านั้น (docs/fix/storage/client-supplied-logo-avatar-url.md)
    address: z.string().optional().nullable(),
    mobile: z.string().refine(
        val => !val || val.length === 0 || /^0[689]\d{8}$/.test(val),
        {message: MessageKeyMap.validate.invalidPhoneNumber}
    ).optional(),
    phone: z.string().optional().nullable(),
});
export type WorkSpaceProfileUpdateCommand = z.infer<typeof WorkSpaceProfileUpdateSchema>;

export const WorkSpaceIdSchema = z.string().min(1, MessageKeyMap.validate.required);
export type WorkSpaceIdCommand = z.infer<typeof WorkSpaceIdSchema>;

// Response ของ workspace-profile-read — ตั้งใจไม่ import WorkSpaceProps จาก domain/entities มาใช้ตรงๆ
// (แม้ orchestrator จะ toJSON() ได้ค่าตรงกันพอดี) เพื่อกันไม่ให้ field ภายในของ entity (เช่น id, tenantId,
// deletedAt) หลุดออกไปเป็น public contract โดยไม่ได้ตั้งใจ ถ้า entity เปลี่ยน shape ต้องมาแก้ DTO นี้เอง
// ไม่ใช่ไหลตามไปเงียบๆ (pattern เดียวกับ IResponseBillingCycle ใน billingCycle.dto.ts)
export interface IResponseWorkSpaceProfile {
    // id ไม่ใช่ความลับ (อยู่ใน cookie active_workspace_id และรายการ workspace อยู่แล้ว) — หน้า dashboard ใช้ตรวจว่า tab อื่นสลับ
    // workspace ไปแล้วหรือยัง ดู docs/fix/workspace/multi-tab-workspace-guard.md
    id: string;
    name: string;
    description?: string | null;
    logoUrl?: string | null;
    logoPath?: string | null;
    logoBucket?: string | null;
    address?: string | null;
    mobile?: string | null;
    phone?: string | null;
    setupCompletedAt?: Date | null;
    tourCompletedAt?: Date | null;
}
