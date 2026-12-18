import {z} from "zod";
import {validateKey} from "@/messages";
// Email Schema
export const EmailSchema = z.string()
    .trim()
    .min(1, validateKey.required)
    .email(validateKey.invalidEmail);
// Password Schema
export const PasswordSchema = z.string()
    .min(1, validateKey.required)
    .min(8, validateKey.passwordMinLength)
    .max(32, validateKey.passwordMaxLength)
// Mobile Schema
export const MobileSchema = z
    .string()
    .min(1, validateKey.required)
    .refine(
        val => !val || val.length === 0 || /^0[689]\d{8}$/.test(val),
        {message: validateKey.invalidPhoneNumber}
    )
// Image Schema
export const ImageSchema = z.any().refine(
    v => v === null || v === "" || v instanceof File || (typeof v === "string"),
    {message: validateKey.invalidFileOrUrl}
).optional()
// Number Schema
export const NumberSchema = z.string().regex(/^[0-9]*$/, validateKey.invalidNumber)
// Sorting Schema
export const sortSchema = z.object({
    field: z.string().default("id"),
    order: z.enum(["ASC", "DESC"]).optional().default("DESC"),
})
// Request List Schema — filter เป็น required: filter schema ทุกตัวมี workSpaceId ที่ action เติมจาก session เสมอ ถ้า
// filter หายไป Prisma จะตัดเงื่อนไข workSpaceId ทิ้งและคืนข้อมูลทุก tenant ดู
// docs/fix/security/list-scope-and-membership-fallback.md
export const RequestListSchema = <T extends z.ZodType>(filterSchema: T) =>
    z.object({
        skip: z.number().min(0, validateKey.invalidSkip).default(0), // Skip ต้องไม่ติดลบ
        take: z.number().positive(validateKey.invalidTake).default(1),    // Take ต้องมากกว่า 0
        search: z.string().optional(),                                 // Search เป็น optional
        filter: filterSchema,                                          // Dynamic filter schema (มี workSpaceId เสมอ)
        sort: sortSchema.array().optional(),
    });

// input ที่ client ส่งเข้า list action — filter optional และห้ามมี workSpaceId (action เติมจาก session เอง)
export type ClientListRequest<T extends { filter: object }> =
    Omit<T, 'filter'> & { filter?: Omit<T['filter'], 'workSpaceId'> };
// Delete Schema
export const DeleteSchema = z.object({
    ids: z.array(z.string()).min(1, validateKey.required)
        .or(z.array(z.number()).min(1, validateKey.required)),
})

export const DeleteIdSchema = z.string().min(1, validateKey.required)
