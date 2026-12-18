import {MessageKeyMap} from "@/messages";
import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";

export const RoomSubscriptionSchema = z.object({
    id: z.string().optional(),
    roomId: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(),
    name: z.string().min(1, MessageKeyMap.validate.required),
    amount: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>()),
    isActive: z.boolean().default(true),
    createdAt: z.date().optional(),
    updatedAt: z.date().optional(),
    deletedAt: z.date().nullable().optional(),
});
export type RoomSubscriptionCommand = z.infer<typeof RoomSubscriptionSchema>;

export const RoomSubscriptionUpdateSchema = RoomSubscriptionSchema.extend({
    id: z.string().min(1, MessageKeyMap.validate.required),
});

// ใช้กับ "เพิ่ม/แก้ไขรายการ" ที่เลือกได้หลายห้องพร้อมกัน (fan-out เป็นหลาย RoomSubscription rows ในคำขอเดียว) ดู
// docs/feature/billing/room-subscription-group-by-name.md
export const RoomSubscriptionGroupSchema = z.object({
    originalName: z.string().optional(), // ไม่มี = create กลุ่มใหม่, มี = กำลังแก้ไขกลุ่มที่มีชื่อนี้อยู่
    name: z.string().min(1, MessageKeyMap.validate.required),
    workSpaceId: z.string().optional(),
    amount: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>()),
    isActive: z.boolean().default(true),
    roomIds: z.array(z.string().min(1)).min(1, MessageKeyMap.validate.required),
});
export type RoomSubscriptionGroupCommand = z.infer<typeof RoomSubscriptionGroupSchema>;

export const RoomSubscriptionGroupUpdateSchema = RoomSubscriptionGroupSchema.extend({
    originalName: z.string().min(1, MessageKeyMap.validate.required),
    // ต่างจาก create — ยอมให้ roomIds ว่างได้ตอนแก้ไข: ถอดติ๊กทุกห้องแล้วบันทึก = ลบรายการนี้ออกจากทุกห้อง
    // (เทียบเท่า "ลบทั้งกลุ่ม") แทนที่จะต้องมี action ลบแยกต่างหาก
    roomIds: z.array(z.string().min(1)),
});
export type RoomSubscriptionGroupUpdateCommand = z.infer<typeof RoomSubscriptionGroupUpdateSchema>;

export const RoomSubscriptionFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    roomId: z.string().optional(),
    name: z.string().optional(),
    isActive: z.boolean().optional(),
});
export const RequestListRoomSubscriptionSchema = RequestListSchema(RoomSubscriptionFilterSchema);
export type RequestListRoomSubscriptionCommand = z.infer<typeof RequestListRoomSubscriptionSchema>;

export interface IResponseListRoomSubscription extends ResponseListCommand {
    data: RoomSubscriptionCommand[];
}

// orchestrator/usecase-level เท่านั้น — isLocked เป็น field ที่ RoomSubscriptionEditableGuardService คำนวณ
// (binary lock ตาม createdAt) ไม่ใช่ field ที่ repository.list() คืนได้เอง (mirror SpecialChargeListItem)
export interface RoomSubscriptionListItem extends RoomSubscriptionCommand {
    isLocked: boolean;
}

// ตัวเลือก "เลือกกลุ่มที่มีอยู่" ใน modal แก้ไขบิล — 1 ชื่อ = 1 กลุ่ม ราคาของแถวล่าสุด (ตรงกับหัวการ์ดหน้า Settings)
// ดู docs/fix/billing/edit-invoice-subscription-mechanic.md
export interface RoomSubscriptionGroupOption {
    name: string;
    amount: number;
}

export interface IResponseListRoomSubscriptionWithLock extends ResponseListCommand {
    data: RoomSubscriptionListItem[];
}
