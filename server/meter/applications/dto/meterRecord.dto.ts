import {MessageKeyMap} from "@/messages";
import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";

export const MeterRecordUtilityTypeSchema = z.enum(['ELECTRIC', 'WATER']);

const DecimalInputSchema = z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>());

const MeterRecordBaseSchema = z.object({
    id: z.string().optional(),
    roomId: z.string().min(1, MessageKeyMap.validate.required),
    type: MeterRecordUtilityTypeSchema,
    prevReading: DecimalInputSchema,
    currReading: DecimalInputSchema,
    unitPrice: DecimalInputSchema,
    totalAmount: DecimalInputSchema.optional(),
    cycleMonth: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>().int().min(1).max(12)),
    cycleYear: z.union([z.string(), z.number()]).pipe(z.coerce.number<string | number>().int().min(1)),
    isActive: z.boolean().default(false),
    reason: z.string().optional(),
    referenceId: z.string().nullable().optional(),
    actorId: z.string().optional(),
    createdAt: z.date().optional(),
    updatedAt: z.date().optional(),
    deletedAt: z.date().nullable().optional(),
});

export const MeterRecordSchema = MeterRecordBaseSchema.refine((data) => data.currReading >= data.prevReading, {
    message: MessageKeyMap.error.currReadingLessThanPrevious,
    path: ['currReading'],
});

export type MeterRecordCommand = z.infer<typeof MeterRecordSchema>;

export const MeterRecordFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    roomId: z.string().optional(),
    type: MeterRecordUtilityTypeSchema.optional(),
    cycleMonth: z.number().int().min(1).max(12).optional(),
    cycleYear: z.number().int().min(1).optional(),
});

export const RequestListMeterRecordSchema = RequestListSchema(MeterRecordFilterSchema);
export type RequestListMeterRecordCommand = z.infer<typeof RequestListMeterRecordSchema>;

export interface IResponseListMeterRecord extends ResponseListCommand {
    data: MeterRecordCommand[];
}
