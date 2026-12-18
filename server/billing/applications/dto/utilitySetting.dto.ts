import {MessageKeyMap} from "@/messages";
import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";
import {hasAtMostDecimals, UNIT_PRICE_MAX_DECIMALS} from "@/server/share/libs/money";

// v3 required_error ใช้เฉพาะตอนไม่ส่งค่ามา — คงไว้แบบเดิม (ค่าที่ไม่อยู่ใน enum ได้ข้อความตั้งต้น) ดู docs/fix/security/zod-4-migration.md
export const UtilitySettingTypeSchema = z.enum(['ELECTRIC', 'WATER'], {
    error: (issue) => (issue.input === undefined ? MessageKeyMap.validate.required : undefined),
});

// อัตรารับได้สูงสุด 4 ตำแหน่ง (คอลัมน์ Decimal(10,4)) — เกินกว่านั้น DB ปัดเงียบๆ ขณะที่ยอดคิดจากค่าเต็ม
// ใช้ร่วม create/update/preview ทั้ง form (zodResolver) และ action (parseAsync) ดู docs/fix/billing/unit-price-four-decimals.md
const UnitPriceSchema = z.union([z.string(), z.number()]).pipe(
    z.coerce.number<string | number>()
        .min(1, MessageKeyMap.validate.invalidNumber)
        .refine((value) => hasAtMostDecimals(value, UNIT_PRICE_MAX_DECIMALS), MessageKeyMap.validate.unitPriceMaxDecimals),
);

export const UtilitySettingSchema = z.object({
    id: z.string().optional(),
    workSpaceId: z.string().optional(),
    type: UtilitySettingTypeSchema,
    unitPrice: UnitPriceSchema,
    isActive: z.boolean().default(true),
    createdAt: z.date().optional(),
    updatedAt: z.date().optional(),
    deletedAt: z.date().nullable().optional(),
});
export type UtilitySettingCommand = z.infer<typeof UtilitySettingSchema>;

// เดือนที่อัตราใหม่เริ่มใช้ (docs/fix/billing/rate-change-flow.md D2) — ไม่ส่ง = ประเภทนี้ยังไม่มีเลขมิเตอร์ (server ตรวจซ้ำเอง)
export const RateEffectiveFromSchema = z.enum(['LATEST_READING_MONTH', 'NEXT_MONTH']);
export type RateEffectiveFrom = z.infer<typeof RateEffectiveFromSchema>;

export const UtilitySettingUpdateSchema = UtilitySettingSchema.extend({
    id: z.string().min(1, MessageKeyMap.validate.required),
    effectiveFrom: RateEffectiveFromSchema.optional(),
});
export type UtilitySettingUpdateCommand = z.infer<typeof UtilitySettingUpdateSchema>;

export const UtilityRateChangePreviewSchema = z.object({
    type: UtilitySettingTypeSchema,
    unitPrice: UnitPriceSchema,
});
export type UtilityRateChangePreviewCommand = z.infer<typeof UtilityRateChangePreviewSchema>;

export interface UtilityRateChangePreview {
    cycleMonth: number;
    cycleYear: number;
    repriceCount: number;
    roomCount: number;
}

export const UtilitySettingFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    type: UtilitySettingTypeSchema.optional(),
    isActive: z.boolean().optional(),
});
export const RequestListUtilitySettingSchema = RequestListSchema(UtilitySettingFilterSchema);
export type RequestListUtilitySettingCommand = z.infer<typeof RequestListUtilitySettingSchema>;

export interface IResponseListUtilitySetting extends ResponseListCommand {
    // effectiveFromCycle ของหัว chain — หน้าตั้งค่าแสดง "เริ่มใช้ <เดือน>" (docs/fix/billing/rate-change-flow.md)
    data: (UtilitySettingCommand & { effectiveFromCycle?: number | null })[];
}
