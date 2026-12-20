import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {CatalogNameSchema, IdSchema, MoveDirectionSchema, PriceSchema, WorkSpaceIdSchema} from "@/server/catalog/applications/dto/product.dto";

// B3 — แพ็ก — docs/feature/bakery/B3-pack-types-presets.md · workSpaceId มาจาก getAuthorizedActionContext() เสมอ (action ใส่หลัง spread)
// เพดานขนาดแพ็ก — กันพิมพ์เกิน และจำกัดจำนวนแถวในสูตรไปในตัว (แต่ละแถว ≥ 1 ลูก และยอดรวมต้องเท่าขนาดแพ็ก)
export const PACK_BALL_MAX = 1000;

// จำนวนลูก: จำนวนเต็ม 1..PACK_BALL_MAX · รับตัวเลขที่มาเป็นข้อความจากฟอร์ม
export const BallCountSchema = z.union([z.string(), z.number()], {error: MessageKeyMap.validate.required})
    .pipe(z.coerce.number<string | number>({error: MessageKeyMap.validate.invalidNumber})
        .int(MessageKeyMap.validate.ballCountInteger)
        .min(1, MessageKeyMap.validate.ballCountMin)
        .max(PACK_BALL_MAX, MessageKeyMap.validate.ballCountMax));

export const PackTypeCreateSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    name: CatalogNameSchema,
    ballCount: BallCountSchema,
    price: PriceSchema,
});
export type PackTypeCreateCommand = z.infer<typeof PackTypeCreateSchema>;

export const PackTypeUpdateSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    id: IdSchema,
    name: CatalogNameSchema.optional(),
    ballCount: BallCountSchema.optional(),
    price: PriceSchema,
    isActive: z.boolean().optional(),
});
export type PackTypeUpdateCommand = z.infer<typeof PackTypeUpdateSchema>;

export const PackTypeMoveSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    id: IdSchema,
    direction: MoveDirectionSchema,
});
export type PackTypeMoveCommand = z.infer<typeof PackTypeMoveSchema>;

// ฟอร์มเพิ่ม/แก้แพ็ก (ชื่อ + กี่ลูก) — กติกาเดียวกับ server
export const PackTypeFormSchema = z.object({name: CatalogNameSchema, ballCount: BallCountSchema});
export type PackTypeForm = z.input<typeof PackTypeFormSchema>;

export interface IResponsePackType {
    id: string;
    name: string;
    ballCount: number;
    price: number | null;
    isActive: boolean;
    sortOrder: number;
}
