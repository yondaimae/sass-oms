import {z} from "zod";
import {MessageKeyMap} from "@/messages";

export const signInEmailSchema = z.object({
    email: z.string().min(1, MessageKeyMap.validate.required),
    password: z.string().min(1, MessageKeyMap.validate.required),
})

export type SignInEmailCommand = z.infer<typeof signInEmailSchema>
