import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {isIsoDate, isShopDateInRange} from "@/server/order/domain/services/orderDate.service";
import {ORDER_CHANNEL_VALUES, OrderChannelValue, OrderStatusValue} from "@/server/order/domain/entities/order.entity";
import type {OrderCatalogOptions} from "@/server/order/domain/contracts/catalogOrderOptions.repository";

// B4 — ออเดอร์ — docs/feature/bakery/B4-order-entry.md กติกา 1–7
// workSpaceId มาจาก getAuthorizedActionContext() เสมอ (action ใส่หลัง spread) — client ส่งมาไม่ได้
// แป้ง/ไส้/แพ็ก/สูตร "เปิดอยู่ไหม · เป็นของร้านนี้ไหม" ตรวจที่ orchestrator (ต้องรู้ข้อมูลสดของ catalog)

// กติกา 1 — ช่องทางคงที่: LINE · Facebook · โทรศัพท์ · หน้าร้าน · อื่นๆ
export const ORDER_CHANNELS = ORDER_CHANNEL_VALUES;
export const CUSTOMER_NAME_MAX = 100;
export const ORDER_NOTE_MAX = 500;
export const ORDER_BALL_MAX = 10_000; // ต่อแถว — กันพิมพ์เกิน
export const ORDER_PACK_MAX = 1_000; // ต่อชนิดแพ็ก
export const ORDER_ITEMS_MAX = 200;
export const ORDER_PACKS_MAX = 100;
// คอลัมน์ Decimal(10,2) เก็บได้ไม่เกิน 99,999,999.99 (เกิน = validation ไม่ใช่ 500 จาก Postgres)
export const ORDER_AMOUNT_MAX = 99_999_999.99;

const WorkSpaceIdSchema = z.string().min(1);
const IdSchema = z.string({error: MessageKeyMap.validate.required}).min(1, MessageKeyMap.validate.required);
const emptyToNull = (value: unknown) => (value === '' || value === undefined ? null : value);

export const OrderChannelSchema = z.enum(ORDER_CHANNELS, {
    error: (issue) => issue.input === undefined ? MessageKeyMap.validate.required : undefined,
});

// กติกา 2 — วันตามปฏิทิน "YYYY-MM-DD" (ไม่แปลงเป็นเวลา) · ไม่ใส่ = required · วันที่ไม่มีจริง = invalidDate
export const OrderDateSchema = z.string({error: MessageKeyMap.validate.required})
    .trim()
    .min(1, MessageKeyMap.validate.required)
    .refine(isIsoDate, MessageKeyMap.validate.invalidDate);

const hasAtMostTwoDecimals = (value: number) => Math.abs(Math.round(value * 100) - value * 100) < 1e-6;

// กติกา 7 — ค่าขนม/ค่าส่ง กรอกเอง ≥ 0 ทศนิยม ≤ 2 · รับตัวเลขที่มาเป็นข้อความจากฟอร์ม · ว่าง = required
export const OrderAmountSchema = z.preprocess(
    (value) => (value === '' || value === null ? undefined : value),
    z.union([z.string(), z.number()], {error: MessageKeyMap.validate.required})
        .pipe(z.coerce.number<string | number>({error: MessageKeyMap.validate.invalidNumber})
            .min(0, MessageKeyMap.validate.amountNotNegative)
            .max(ORDER_AMOUNT_MAX, MessageKeyMap.validate.priceTooHigh))
        .refine(hasAtMostTwoDecimals, MessageKeyMap.validate.priceMaxTwoDecimals),
);

const integerSchema = (min: number, max: number, minKey: string, maxKey: string, intKey: string) =>
    z.union([z.string(), z.number()], {error: MessageKeyMap.validate.required})
        .pipe(z.coerce.number<string | number>({error: MessageKeyMap.validate.invalidNumber})
            .int(intKey)
            .min(min, minKey)
            .max(max, maxKey));

export const OrderBallCountSchema = integerSchema(1, ORDER_BALL_MAX, MessageKeyMap.validate.ballCountMin, MessageKeyMap.validate.orderBallCountMax, MessageKeyMap.validate.ballCountInteger);
const PackQuantitySchema = z.preprocess((value) => (value === '' || value === undefined ? 0 : value),
    integerSchema(0, ORDER_PACK_MAX, MessageKeyMap.validate.amountNotNegative, MessageKeyMap.validate.orderPackQuantityMax, MessageKeyMap.validate.orderPackQuantityInteger));

// B4b — สูตรที่เติมในออเดอร์ · จำนวนแพ็ก ≥ 1 · ซ้ำสูตรเดิม = รวมจำนวนที่ composition · แถวขนมที่มี presetId ต้องมีสูตรนั้นในรายการนี้ (ตรวจที่ orchestrator)
const PresetQuantitySchema = integerSchema(1, ORDER_PACK_MAX, MessageKeyMap.validate.orderPresetQuantityMin, MessageKeyMap.validate.orderPackQuantityMax, MessageKeyMap.validate.orderPackQuantityInteger);
export const OrderPresetSchema = z.object({
    presetId: IdSchema,
    quantity: PresetQuantitySchema,
});

export const OrderItemSchema = z.object({
    productId: IdSchema,
    // "" หรือไม่ส่ง = แป้งที่ไม่มีไส้
    productAttributeId: z.preprocess(emptyToNull, z.string().min(1).nullable()),
    ballCount: OrderBallCountSchema,
    presetId: z.preprocess(emptyToNull, z.string().min(1).nullable()),
});

// กติกา 5 — จำนวนต่อแพ็ก ≥ 0 · เก็บเฉพาะที่ > 0 (ตัดทิ้งที่นี่) · ต้องมีอย่างน้อย 1 แพ็ก (refine ด้านล่าง)
export const OrderPackSchema = z.object({
    packTypeId: IdSchema,
    quantity: PackQuantitySchema,
});

const orderContentShape = {
    customerName: z.string({error: MessageKeyMap.validate.required})
        .trim()
        .min(1, MessageKeyMap.validate.required)
        .max(CUSTOMER_NAME_MAX, MessageKeyMap.validate.nameMaxLength),
    channel: OrderChannelSchema,
    orderedOn: OrderDateSchema,
    dueOn: OrderDateSchema,
    items: z.array(OrderItemSchema, {error: MessageKeyMap.validate.orderItemsRequired})
        .min(1, MessageKeyMap.validate.orderItemsRequired)
        .max(ORDER_ITEMS_MAX),
    presets: z.array(OrderPresetSchema).max(ORDER_PACKS_MAX).default([]),
    packs: z.array(OrderPackSchema, {error: MessageKeyMap.validate.orderPacksRequired})
        .max(ORDER_PACKS_MAX)
        .transform((packs) => packs.filter((pack) => pack.quantity > 0)),
    itemsAmount: OrderAmountSchema,
    shippingAmount: OrderAmountSchema,
    note: z.preprocess(
        (value) => (typeof value === 'string' && value.trim() === '' ? null : value ?? null),
        z.string().trim().max(ORDER_NOTE_MAX, MessageKeyMap.validate.textMaxLength).nullable(),
    ),
};

type OrderContentShape = {
    orderedOn: string;
    dueOn: string;
    items: { productId: string; productAttributeId: string | null; presetId: string | null; ballCount: number }[];
    presets: { presetId: string; quantity: number }[];
    packs: { packTypeId: string; quantity: number }[];
};

// กติกา 2 — วันส่งก่อนวันสั่งไม่ได้ (YYYY-MM-DD เทียบเป็นข้อความได้) · กติกา 5 — ต้องมีแพ็กอย่างน้อย 1
const withOrderRules = <T extends z.ZodType<OrderContentShape>>(schema: T) => schema
    .refine((value) => !isIsoDate(value.orderedOn) || !isIsoDate(value.dueOn) || value.dueOn >= value.orderedOn, {
        message: MessageKeyMap.validate.dueBeforeOrdered,
        path: ['dueOn'],
    })
    .refine((value) => value.packs.length > 0, {message: MessageKeyMap.validate.orderPacksRequired, path: ['packs']})
    // B6 ข้อ 8 — ทุกสูตรต้องมีแถวขนมอย่างน้อย 1 แถว (กันบันทึกเป็น "สูตร × n · 0 ลูก") — ตรงกับที่ UI เอาสูตรออกเมื่อลบแถวสุดท้าย
    .refine((value) => value.presets.every((preset) => value.items.some((item) => item.presetId === preset.presetId)),
        {message: MessageKeyMap.validate.orderPresetNeedsItems, path: ['presets']})
    // review L9 — คู่ซ้ำ/แพ็กซ้ำถูกรวมเป็นแถวเดียวตอนบันทึก → เพดานต้องตรวจหลังรวมด้วย
    .refine((value) => [...sumBy(value.items, (item) => `${item.presetId ?? ''}|${item.productId}:${item.productAttributeId ?? ''}`, (item) => item.ballCount).values()]
        .every((total) => total <= ORDER_BALL_MAX), {message: MessageKeyMap.validate.orderBallCountMax, path: ['items']})
    .refine((value) => [...sumBy(value.packs, (pack) => pack.packTypeId, (pack) => pack.quantity).values()]
        .every((total) => total <= ORDER_PACK_MAX), {message: MessageKeyMap.validate.orderPackQuantityMax, path: ['packs']});

function sumBy<T>(rows: T[], key: (row: T) => string, amount: (row: T) => number): Map<string, number> {
    const totals = new Map<string, number>();
    for (const row of rows) totals.set(key(row), (totals.get(key(row)) ?? 0) + amount(row));
    return totals;
}

export const OrderCreateSchema = withOrderRules(z.object({workSpaceId: WorkSpaceIdSchema, ...orderContentShape}));
export type OrderCreateCommand = z.infer<typeof OrderCreateSchema>;

export const OrderUpdateSchema = withOrderRules(z.object({workSpaceId: WorkSpaceIdSchema, id: IdSchema, ...orderContentShape}));
export type OrderUpdateCommand = z.infer<typeof OrderUpdateSchema>;

// ฟอร์มหน้า / (ฝั่ง client) — กติกาเดียวกับ server
export const OrderFormSchema = withOrderRules(z.object(orderContentShape));
export type OrderFormInput = z.input<typeof OrderFormSchema>;
export type OrderFormOutput = z.output<typeof OrderFormSchema>;

// ยกเลิก / ลบ — id ของออเดอร์ + workSpaceId จาก context
export const OrderTargetSchema = z.object({workSpaceId: WorkSpaceIdSchema, id: IdSchema});
export type OrderTargetCommand = z.infer<typeof OrderTargetSchema>;

// หน้า / — ค้าง (ค่าเริ่มต้น) · ยกเลิกแล้ว · เสร็จแล้ว (B6b)
export const OrderPageSchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    status: z.enum(['PENDING', 'CANCELLED', 'DONE']).default('PENDING'),
});
export type OrderPageCommand = z.infer<typeof OrderPageSchema>;

// B5 — แท็บ "ทำ": วันที่ส่งมาเป็นข้อความ (จาก ?date=) · ผิดรูปแบบ/ไม่มีจริง orchestrator ใช้วันนี้แทน (ไม่ error)
export const ProductionSummarySchema = z.object({
    workSpaceId: WorkSpaceIdSchema,
    // ยาวเกิน = ไม่ใช่วันที่แน่นอน → undefined (ไม่ error — review M1) · รูปแบบ/วันที่ไม่มีจริงตรวจที่ orchestrator
    date: z.string().optional().transform((value) => (value !== undefined && value.length <= 20 ? value.trim() : undefined)),
});
export type ProductionSummaryCommand = z.infer<typeof ProductionSummarySchema>;

// B8 R2 — "คำนวณยอดที่ต้องทำ" ตามช่วงวันส่ง (docs/feature/bakery/B8-production-range.md) — ต่างจาก ProductionSummarySchema:
// ช่วงผิด = error (ไม่ fallback วันนี้) · วันที่จริง 2000–2099 · to >= from (วันเดียวได้) · ฟอร์ม client ใช้กติกาเดียวกัน
const isProductionRangeDate = (value: string) => isIsoDate(value) && isShopDateInRange(value);
const ProductionRangeDateSchema = z.string({error: MessageKeyMap.validate.required})
    .trim()
    .min(1, {message: MessageKeyMap.validate.required, abort: true})
    .refine(isProductionRangeDate, MessageKeyMap.validate.invalidDate);

const productionRangeShape = {from: ProductionRangeDateSchema, to: ProductionRangeDateSchema};
const withProductionRangeRule = <T extends z.ZodType<{ from: string; to: string }>>(schema: T) =>
    // เทียบเฉพาะเมื่อทั้งสองช่องเป็นวันที่ถูกต้อง (zod 4 รัน refine ของ object ต่อแม้ช่องผิด — กัน error ซ้อนที่ช่อง to)
    schema.refine((value) => !isProductionRangeDate(value.from) || !isProductionRangeDate(value.to) || value.to >= value.from, {message: MessageKeyMap.validate.productionRangeEndBeforeStart, path: ['to']});

export const ProductionRangeSchema = withProductionRangeRule(z.object({workSpaceId: WorkSpaceIdSchema, ...productionRangeShape}));
export type ProductionRangeCommand = z.infer<typeof ProductionRangeSchema>;

export const ProductionRangeFormSchema = withProductionRangeRule(z.object(productionRangeShape));
export type ProductionRangeFormInput = z.input<typeof ProductionRangeFormSchema>;

// input ที่ client ส่งเข้า action (ไม่มี workSpaceId — action เติมจาก session)
export type OrderClientInput<T extends z.ZodType> = Omit<z.input<T>, 'workSpaceId'>;

export interface IResponseOrderItem {
    productId: string;
    productAttributeId: string | null;
    productName: string;
    attributeName: string | null;
    ballCount: number;
    presetId: string | null;
}

export interface IResponseOrderPack {
    packTypeId: string;
    packTypeName: string;
    packBallCount: number;
    quantity: number;
}

// B4b — สูตรที่เติมในออเดอร์ + ยอดลูกของแถวสูตรนั้น (ใช้แยกบล็อก "สั่งตามสูตร" บนการ์ด/ฟอร์ม)
export interface IResponseOrderPreset {
    presetId: string;
    presetName: string;
    quantity: number;
    ballCount: number;
}

export interface IResponseOrder {
    id: string;
    customerName: string;
    channel: OrderChannelValue;
    orderedOn: string;
    dueOn: string;
    itemsAmount: number;
    shippingAmount: number;
    totalAmount: number; // = ค่าขนม + ค่าส่ง (คำนวณ ไม่เก็บ)
    status: OrderStatusValue;
    note: string | null;
    cancelledAt: string | null;
    doneAt: string | null; // B6b — ใช้โชว์วันที่เสร็จในหน้า "เสร็จแล้ว"
    items: IResponseOrderItem[];
    packs: IResponseOrderPack[];
    presets: IResponseOrderPreset[];
    presetBalls: number; // ลูกจากสูตรทั้งหมด
    singleBalls: number; // ลูกสั่งแยกเดี่ยว (ไม่อยู่ในสูตรใด)
    totalBalls: number;
    packCapacity: number; // ข้อมูลแสดงเท่านั้น (กติกา 6)
}

export interface IResponseOrderPage {
    orders: IResponseOrder[];
    options: OrderCatalogOptions; // ตัวเลือกที่เปิดอยู่ + สูตรที่ใช้ได้ (คำนวณสด)
    today: string; // วันนี้ตามเวลาไทย — ค่าเริ่มต้นของวันสั่ง
}
