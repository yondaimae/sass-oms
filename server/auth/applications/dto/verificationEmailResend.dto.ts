import {z} from "zod";
import {EmailSchema} from "@/server/share/zod/schema";

export const verificationEmailResendSchema = z.object({
    email: EmailSchema,
});
export type VerificationEmailResendCommand = z.infer<typeof verificationEmailResendSchema>;
