import {z} from "zod";
import {MessageKeyMap} from "@/messages";

// B2 — สินค้า (แป้ง) + ตัวเลือก (ไส้) — docs/feature/bakery/B2-products-attributes.md
// workSpaceId มาจาก getAuthorizedActionContext() เสมอ (action ใส่หลัง spread) — client ส่งมาไม่ได้
export const CATALOG_NAME_MAX = 100;

// กติกา 1: ตัดช่องว่างหน้าหลัง · ห้ามว่าง (มีแต่ช่องว่าง = ว่าง) · ไม่ใส่เลย = key required (zod 4)
export const CatalogNameSchema = z.string({error: MessageKeyMap.validate.required})
    .trim()
    .min(1, MessageKeyMap.validate.required)
    .max(CATALOG_NAME_MAX, MessageKeyMap.validate.nameMaxLength);

// มติข้อ 2: ราคา (ยังไม่มี UI) = null/ไม่ส่ง หรือ > 0 ทศนิยมไม่เกิน 2 ตำแหน่ง · รับตัวเลขที่มาเป็นข้อความจากฟอร์ม · "" = ไม่ใส่
// review L3 — คอลัมน์ Decimal(10,2) เก็บได้ไม่เกิน 99,999,999.99 (เกิน = validation ไม่ใช่ 500 จาก Postgres)
export const PRICE_MAX = 99_999_999.99;
const hasAtMostTwoDecimals = (value: number) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
export const PriceSchema = z.preprocess(
    (value) => (value === '' ? null : value),
    z.union([z.string(), z.number()])
        .pipe(z.coerce.number<string | number>().gt(0, MessageKeyMap.validate.amountIsPositive).max(PRICE_MAX, MessageKeyMap.validate.priceTooHigh))
        .refine(hasAtMostTwoDecimals, MessageKeyMap.validate.priceMaxTwoDecimals)
        .nullable()
        .optional(),
);

// enum ที่ขาดได้ key required · ค่าที่ไม่รู้จักได้ข้อความตั้งต้นของ zod
export const MoveDirectionSchema = z.enum(['UP', 'DOWN'], {
    error: (issue) => issue.input === undefined ? MessageKeyMap.validate.required : undefined,
});

// ฟอร์มชื่อในหน้า /settings/products (เพิ่ม/แก้ชื่อแป้งและไส้) — กติกาชื่อเดียวกับ server
export const CatalogNameFormSchema = z.object({name: CatalogNameSchema});
export type CatalogNameForm = z.infer<typeof CatalogNameFormSchema>;

export const WorkSpaceIdSchema = z.string().min(1);
export const IdSchema = z.string().min(1, MessageKeyMap.validate.required);

export const ProductCreateSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    name: CatalogNameSchema,
    price: PriceSchema,
});
export type ProductCreateCommand = z.infer<typeof ProductCreateSchema>;

export const ProductUpdateSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    id: IdSchema,
    name: CatalogNameSchema.optional(),
    price: PriceSchema,
    isActive: z.boolean().optional(),
});
export type ProductUpdateCommand = z.infer<typeof ProductUpdateSchema>;

export const ProductMoveSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    id: IdSchema,
    direction: MoveDirectionSchema,
});
export type ProductMoveCommand = z.infer<typeof ProductMoveSchema>;

export const ProductAttributeCreateSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    productId: IdSchema,
    // B3 Rule G (ส่งต่อ B2) — ไม่รับ groupName จาก client: orchestrator ใส่ "ไส้" เอง (zod ตัด key ที่ไม่รู้จักทิ้ง) · ต่อเป็น variant ทีหลังค่อยเปิด
    name: CatalogNameSchema,
});
export type ProductAttributeCreateCommand = z.infer<typeof ProductAttributeCreateSchema>;

export const ProductAttributeUpdateSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    id: IdSchema,
    name: CatalogNameSchema.optional(),
    isActive: z.boolean().optional(),
});
export type ProductAttributeUpdateCommand = z.infer<typeof ProductAttributeUpdateSchema>;

export const ProductAttributeMoveSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    id: IdSchema,
    direction: MoveDirectionSchema,
});
export type ProductAttributeMoveCommand = z.infer<typeof ProductAttributeMoveSchema>;

// ลบ: id ของแถว + workSpaceId จาก context
export interface CatalogDeleteCommand {
    id: string;
    workSpaceId: string;
}

// input ที่ client ส่งเข้า action (ไม่มี workSpaceId — action เติมจาก session)
export type ClientInput<T extends z.ZodType> = Omit<z.input<T>, 'workSpaceId'>;

export interface IResponseProductAttribute {
    id: string;
    productId: string;
    groupName: string;
    name: string;
    isActive: boolean;
    sortOrder: number;
}

export interface IResponseProduct {
    id: string;
    name: string;
    price: number | null;
    isActive: boolean;
    sortOrder: number;
    attributes: IResponseProductAttribute[];
}
