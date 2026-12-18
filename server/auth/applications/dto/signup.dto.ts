// Zod schema for form validation
import {z} from "zod";
import {MessageKeyMap} from "@/messages";

export const signUpEmailSchema = z.object({
    email: z
        .string()
        .min(1, MessageKeyMap.validate.required)
        .email({message: MessageKeyMap.validate.invalidEmail}),
    firstName: z.string().min(1, MessageKeyMap.validate.required),
    lastName: z.string().min(1, MessageKeyMap.validate.required),
    password: z
        .string()
        .min(1, {message: MessageKeyMap.validate.required})
        .min(8, {message: MessageKeyMap.validate.passwordMinLength})
        .regex(/[A-Z]/, {message: MessageKeyMap.validate.passwordRequireUppercase})
        .regex(/[!@#$%^&*(),.?":{}|<>]/, {message: MessageKeyMap.validate.passwordRequireSpecialChar}),
    confirmPassword: z.string().min(1, {message: MessageKeyMap.validate.required}),
}).refine(data => data.password === data.confirmPassword, {
    message: MessageKeyMap.validate.invalidPasswordAndConfirmPassword,
    path: ['confirmPassword'],
})
// ฟอร์ม/action รับ confirmPassword แต่ use case ไม่รับ — action ตัดทิ้งหลัง validate (APP-19 docs/feature/launch/phase1-sales-launch.md § 6)
export type SignUpEmailInput = z.infer<typeof signUpEmailSchema>
export type SignUpEmailCommand = Omit<SignUpEmailInput, 'confirmPassword'>
