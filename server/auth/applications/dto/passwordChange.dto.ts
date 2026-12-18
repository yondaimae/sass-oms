import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {PasswordSchema} from "@/server/share/zod/schema";

export const PasswordChangeSchema = z.object({
    currentPassword: PasswordSchema,
    newPassword: PasswordSchema,
    confirmPassword: PasswordSchema,
}).refine(data => data.newPassword === data.confirmPassword, {
    message: MessageKeyMap.validate.invalidPasswordAndConfirmPassword,
    path: ['confirmPassword'],
});
export type PasswordChangeCommand = z.infer<typeof PasswordChangeSchema>;
