import {MessageKeyMap} from "@/messages";
import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";

export const ExpenseMethodSchema = z.enum(['FIXED', 'PER_ROOM', 'PER_PERSON'])
// วิธีที่สร้าง/แก้ได้ตอนนี้ — APP-04b จะเพิ่ม PER_PERSON (ประกาศเป็น string[] ไม่ให้ refine แคบ type ของแถวเก่าที่อ่านกลับมา)
const SUPPORTED_EXPENSE_METHODS: string[] = ['PER_ROOM']
export const CommonExpenseSchema = z.object({
    id: z.string().optional(),
    workSpaceId: z.string().optional(),
    name: z.string().min(1, MessageKeyMap.validate.required),
    amount: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>()),
    // APP-04a — ระบบคิดทุกรายการเต็มจำนวนต่อห้อง (billingCalculation.service) จึงรับเฉพาะ PER_ROOM จนกว่า APP-04b
    // เปิด PER_PERSON — enum ยังคงไว้ให้แถวเก่า (FIXED) อ่านได้ ดู docs/feature/launch/phase1-sales-launch.md § 7
    method: ExpenseMethodSchema.default('PER_ROOM').refine((method) => SUPPORTED_EXPENSE_METHODS.includes(method), {
        message: MessageKeyMap.validate.commonExpenseMethodNotSupported,
    }),
    isActive: z.boolean().default(true),
});
export type CommonExpenseCommand = z.infer<typeof CommonExpenseSchema>;
// Request List Schema
export const CommonExpenseFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    name: z.string().optional()
})
export const RequestListCommonExpenseSchema = RequestListSchema(CommonExpenseFilterSchema)
export type RequestListCommonExpenseCommand = z.infer<typeof RequestListCommonExpenseSchema>

export interface IResponseListCommonExpense extends ResponseListCommand {
    data: CommonExpenseCommand[]
    // APP-04a — หอเลือก "ไม่เก็บค่าส่วนกลาง" (มีค่าเมื่อมาจาก CommonExpenseListOrchestrator)
    notCollected?: boolean
}

export const CommonExpenseNotCollectedSetSchema = z.object({
    workSpaceId: z.string().min(1),
    actorId: z.string().optional(),
});
export type CommonExpenseNotCollectedSetCommand = z.infer<typeof CommonExpenseNotCollectedSetSchema>;
