import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {PasswordSchema} from "@/server/share/zod/schema";

export const resetPasswordSchema = z.object({
    token: z.string().min(1, MessageKeyMap.validate.required),
    newPassword: PasswordSchema,
    confirmPassword: PasswordSchema,
}).refine(data => data.newPassword === data.confirmPassword, {
    message: MessageKeyMap.validate.invalidPasswordAndConfirmPassword,
    path: ['confirmPassword'],
});
export type ResetPasswordCommand = z.infer<typeof resetPasswordSchema>;
