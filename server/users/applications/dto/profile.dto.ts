import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {MobileSchema} from "@/server/share/zod/schema";

export const ProfileUpdateSchema = z.object({
    profileId: z.string().optional(),
    firstName: z.string().min(1, MessageKeyMap.validate.required),
    lastName: z.string().min(1, MessageKeyMap.validate.required),
    phone: MobileSchema.optional().or(z.literal('')),
    avatarPath: z.string().optional().nullable(),
    // ไม่รับ avatarBucket จาก client — server กำหนด AVATAR_BUCKET เอง (docs/fix/storage/storage-path-ownership.md)
    // ไม่รับ avatarUrl จาก client — URL สร้างจาก avatarPath ตอนอ่านเท่านั้น (docs/fix/storage/client-supplied-logo-avatar-url.md)
});
export type ProfileUpdateCommand = z.infer<typeof ProfileUpdateSchema>;

export const ProfileIdSchema = z.string().min(1, MessageKeyMap.validate.required);
export type ProfileIdCommand = z.infer<typeof ProfileIdSchema>;
