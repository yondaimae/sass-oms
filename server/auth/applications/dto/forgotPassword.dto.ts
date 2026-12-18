import {z} from "zod";
import {EmailSchema} from "@/server/share/zod/schema";

export const forgotPasswordSchema = z.object({
    email: EmailSchema,
});
export type ForgotPasswordCommand = z.infer<typeof forgotPasswordSchema>;
