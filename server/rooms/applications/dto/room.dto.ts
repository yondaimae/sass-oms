import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";

export const roomStatusSchema = z.enum(["VACANT", "OCCUPIED"]);

export const roomSchema = z.object({
    id: z.string().optional(),
    // trim ก่อนเทียบชื่อซ้ำ — "A101 " ต้องชนกับ "A101" (APP-20)
    name: z.string().trim().min(1, MessageKeyMap.validate.required),
    // Prisma Decimal มักจะถูกส่งมาเป็น string หรือ number ขึ้นอยู่กับการตั้งค่า
    // ใช้ .pipe(z.coerce.number<string | number>()) เพื่อแปลง input ให้เป็น number อัตโนมัติ
    baseRent: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>()),
    workSpaceId: z.string().optional(),
    // server เติมจาก getAuthorizedActionContext เสมอ — ไม่รับจาก client
    tenantId: z.string().optional(),
    roomTypeId: z.number().default(0),
    status: roomStatusSchema.default("VACANT"),
});

export type RoomCommand = z.infer<typeof roomSchema>;

// Request List Schema
export const RoomFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    name: z.string().optional()
})
export const RequestListRoomSchema = RequestListSchema(RoomFilterSchema)
export type RequestListRoomCommand = z.infer<typeof RequestListRoomSchema>

export interface IResponseListRoom extends ResponseListCommand {
    data: RoomCommand[]
}

// Room Batch Create Schema
export const roomBatchCreatePriceTierSchema = z.object({
    baseRent: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>().positive()),
    roomNumbers: z.array(z.string()),
});

export const roomBatchCreateFloorSchema = z.object({
    floorNumber: z.number().int().positive(),
    roomCount: z.number().int().positive(),
    // เลข local sequence ที่ต้องข้ามเฉพาะชั้นนี้ — รวม (union) กับ excludedLocalSeqNumbers ระดับ command ที่ service
    // default เป็น [] เพื่อให้ caller เดิมที่ไม่รู้จัก field นี้ทำงานเหมือนเดิมทุกประการ
    excludedLocalSeqNumbers: z.array(z.number().int().positive()).default([]),
});

export const roomBatchCreateBuildingSchema = z.object({
    name: z.string().trim().min(1, MessageKeyMap.validate.required),
    floors: z.array(roomBatchCreateFloorSchema).min(1),
});

export const roomBatchCreateSchema = z.object({
    workSpaceId: z.string().optional(),
    tenantId: z.string().optional(), // server เติมจาก getAuthorizedActionContext เสมอ
    excludedLocalSeqNumbers: z.array(z.number().int().positive()).default([]),
    includeBuildingName: z.boolean().default(true),
    includeFloorNumber: z.boolean().default(true),
    buildings: z.array(roomBatchCreateBuildingSchema).min(1),
    priceTiers: z.array(roomBatchCreatePriceTierSchema).min(1),
    // รายชื่อห้องที่ต้องตั้ง status = OCCUPIED (เช่น กรอกห้องที่มีผู้เช่าอยู่แล้วเข้าระบบ) — ห้องที่ไม่ถูกระบุ
    // ที่นี่ทั้งหมดจะเป็น VACANT ตาม default เดิม ทำให้ caller เดิมที่ไม่รู้จัก field นี้ยังทำงานเหมือนเดิมทุกประการ
    occupiedRoomNumbers: z.array(z.string()).default([]),
});

export type RoomBatchCreateCommand = z.infer<typeof roomBatchCreateSchema>;
