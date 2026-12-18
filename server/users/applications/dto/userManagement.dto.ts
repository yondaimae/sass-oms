import {z} from "zod";
import {MessageKeyMap} from "@/messages";

// จำกัดแค่ OWNER/OPERATOR — ไม่รวม SUPER_ADMIN (platform-level role) และ USER (ไม่มี permission ใช้งานจริง)
export const assignableRoleSchema = z.enum(['OWNER', 'OPERATOR']);

export const userListSchema = z.object({
    workSpaceId: z.string(),
});
export type UserListCommand = z.infer<typeof userListSchema>;

export const userInviteSchema = z.object({
    email: z
        .string()
        .min(1, MessageKeyMap.validate.required)
        .email({message: MessageKeyMap.validate.invalidEmail}),
    firstName: z.string().min(1, MessageKeyMap.validate.required),
    lastName: z.string().min(1, MessageKeyMap.validate.required),
    roleId: assignableRoleSchema,
    workSpaceId: z.string().optional(), // เติมจาก getAuthorizedActionContext ฝั่ง action ไม่ต้องกรอกจากฟอร์ม
    tenantId: z.string().optional(), // เติมจาก getAuthorizedActionContext เสมอ (phase 2) ไม่รับจาก client
    actorProfileId: z.string().optional(), // คนที่เพิ่ม — action เติมจาก context ใช้ในอีเมลแจ้งคนที่ถูกเพิ่ม
});
export type UserInviteCommand = z.infer<typeof userInviteSchema>;

export const userRoleChangeSchema = z.object({
    membershipId: z.string().min(1, MessageKeyMap.validate.required),
    roleId: assignableRoleSchema,
    workSpaceId: z.string().optional(),
    actorProfileId: z.string().optional(),
});
export type UserRoleChangeCommand = z.infer<typeof userRoleChangeSchema>;

export const userRemoveSchema = z.object({
    membershipId: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(),
    actorProfileId: z.string().optional(),
});
export type UserRemoveCommand = z.infer<typeof userRemoveSchema>;
