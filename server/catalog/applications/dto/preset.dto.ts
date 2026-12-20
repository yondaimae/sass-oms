import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {CatalogNameSchema, IdSchema, IResponseProduct, MoveDirectionSchema, WorkSpaceIdSchema} from "@/server/catalog/applications/dto/product.dto";
import {BallCountSchema, IResponsePackType, PACK_BALL_MAX} from "@/server/catalog/applications/dto/packType.dto";
import {PresetProblem} from "@/server/catalog/domain/services/presetValidity.service";

// B3 — สูตร — docs/feature/bakery/B3-pack-types-presets.md · ยอดรวมเท่าขนาดแพ็ก / ไส้ถูกแป้ง / คู่ซ้ำ ตรวจที่ orchestrator (ต้องรู้สถานะแป้ง/แพ็กในฐาน)
export const PresetItemSchema = z.object({
    productId: IdSchema,
    // "" หรือไม่ส่ง = แป้งที่ไม่มีไส้
    productAttributeId: z.preprocess((value) => (value === '' || value === undefined ? null : value), z.string().min(1).nullable()),
    ballCount: BallCountSchema,
});

// แต่ละแถว ≥ 1 ลูก และยอดต้องเท่าขนาดแพ็ก (≤ PACK_BALL_MAX) จึงมีได้ไม่เกิน PACK_BALL_MAX แถว
const PresetItemsSchema = z.array(PresetItemSchema, {error: MessageKeyMap.validate.presetItemsRequired})
    .min(1, MessageKeyMap.validate.presetItemsRequired)
    .max(PACK_BALL_MAX);

export const PresetCreateSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    name: CatalogNameSchema,
    packTypeId: IdSchema,
    items: PresetItemsSchema,
});
export type PresetCreateCommand = z.infer<typeof PresetCreateSchema>;

// แก้สูตร: เปิด/ปิด หรือแก้ชื่ออย่างเดียวได้ · แก้เนื้อสูตรต้องส่งแพ็ก + รายการทั้งชุดมาคู่กัน (ตรวจยอดกับแพ็กที่เลือกเสมอ)
export const PresetUpdateSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    id: IdSchema,
    name: CatalogNameSchema.optional(),
    packTypeId: IdSchema.optional(),
    items: PresetItemsSchema.optional(),
    isActive: z.boolean().optional(),
}).refine((value) => (value.packTypeId === undefined) === (value.items === undefined), {
    message: MessageKeyMap.validate.presetItemsRequired,
    path: ['items'],
});
export type PresetUpdateCommand = z.infer<typeof PresetUpdateSchema>;

export const PresetMoveSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    id: IdSchema,
    direction: MoveDirectionSchema,
});
export type PresetMoveCommand = z.infer<typeof PresetMoveSchema>;

// ฟอร์มตัวแก้สูตร (ฝั่ง client) — ยอดรวม = ขนาดแพ็ก ตรวจสดในหน้าจอ + ตรวจซ้ำที่ server
export const PresetFormSchema = z.object({
    name: CatalogNameSchema,
    packTypeId: z.string().min(1, MessageKeyMap.validate.required),
    items: z.array(z.object({
        productId: z.string().min(1, MessageKeyMap.validate.required),
        productAttributeId: z.string(),
        ballCount: BallCountSchema,
    })).min(1, MessageKeyMap.validate.presetItemsRequired),
});
export type PresetForm = z.input<typeof PresetFormSchema>;

export interface IResponsePresetItem {
    productId: string;
    productName: string;
    productAttributeId: string | null;
    attributeName: string | null;
    ballCount: number;
}

export interface IResponsePreset {
    id: string;
    name: string;
    packTypeId: string;
    packTypeName: string;
    packSize: number | null; // null = แพ็กถูกลบ (ไม่รู้ขนาด)
    totalBalls: number;
    isActive: boolean;
    sortOrder: number;
    items: IResponsePresetItem[];
    // ⭐ กติกา 4 — คำนวณตอนอ่าน · problems ว่าง = ใช้ได้ · B4 ให้เลือกเฉพาะ isActive && isUsable
    problems: PresetProblem[];
    isUsable: boolean;
}

// หน้า /settings/presets: รายการสูตร + ตัวเลือกของตัวแก้สูตร (เฉพาะแพ็ก/แป้ง/ไส้ที่เปิดอยู่และไม่ถูกลบ)
// อ่านด้วยสิทธิ์ view_preset ตัวเดียว — role ที่เจ้าของเปิดให้ดูสูตรอย่างเดียวไม่ต้องมี view_product/view_pack_type
export interface IResponsePresetPage {
    presets: IResponsePreset[];
    packTypes: IResponsePackType[];
    products: IResponseProduct[];
}
