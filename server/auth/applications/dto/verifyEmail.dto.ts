import {z} from "zod";
import {MessageKeyMap} from "@/messages";

export const verifyEmailSchema = z.string().min(1, MessageKeyMap.validate.required)

export type VerifyEmailCommand = z.infer<typeof verifyEmailSchema>;

