import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";
import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";

export const BillStatusSchema = z.enum(['DRAFT', 'PUBLISHED', 'PAID']);

export const BillingCycleFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    startDate: z.coerce.date().optional(),
    status: BillStatusSchema.optional(),
    endDate: z.coerce.date().optional(),
    cycleMonth: z.coerce.number().int().min(1).max(12).optional(),
    cycleYear: z.coerce.number().int().min(2000).optional(),
});
export const RequestListBillingCycleSchema = RequestListSchema(BillingCycleFilterSchema);
export type RequestListBillingCycleCommand = z.infer<typeof RequestListBillingCycleSchema>;

export type IResponseInvoiceItem = InvoiceItemProps;

export interface IResponseInvoice {
    id?: string;
    billingCycleId?: string;
    roomId: string;
    grandTotal: number;
    status: z.infer<typeof BillStatusSchema>;
    items?: IResponseInvoiceItem[];
    actorId?: string;
    createdAt?: Date;
}

export interface IResponseBillingCycle {
    id?: string;
    workSpaceId?: string;
    startDate: Date;
    endDate: Date;
    dueDate: Date;
    cycleMonth: number;
    cycleYear: number;
    status: z.infer<typeof BillStatusSchema>;
    totalAmount?: number;
    invoices?: IResponseInvoice[];
    actorId?: string;
    createdAt?: Date;
    updatedAt?: Date;
}

export interface IResponseListBillingCycle extends ResponseListCommand {
    data: IResponseBillingCycle[];
}

export interface IResponseMeterReading {
    // id ของเลขมิเตอร์ — จับคู่กับ InvoiceItem.sourceId (เลขที่บิลอ้างจริง) และราคาที่คิดจริงของเลขนั้น
    // ใช้ในใบแจ้งหนี้ผู้เช่า docs/feature/billing/tenant-print-invoice.md
    id?: string;
    type: 'WATER' | 'ELECTRIC';
    previousMeter: number;
    currentMeter: number;
    unitPrice: number;
    totalAmount: number;
}

export interface IResponseInvoiceSlip {
    id: string;
    slipUrl: string; // signed URL พร้อมใช้แสดงผล
    amount: number;
    paymentDate: Date;
    note?: string;
}

export interface IResponseInvoiceDetail {
    id?: string;
    roomId: string;
    roomName: string;
    baseRent: number;
    grandTotal: number;
    roomStatus?: 'VACANT' | 'OCCUPIED';
    // ห้องที่มีบิลในรอบแต่ตอนนี้ไม่มีผู้เช่าแล้ว (ย้ายออก = VACANT) หรือถูกลบห้อง (DELETED) — ห้องที่มีผู้เช่าไม่มีค่านี้
    // docs/fix/billing/past-month-rooms-with-bills.md
    roomState?: 'VACANT' | 'DELETED';
    status?: z.infer<typeof BillStatusSchema>;
    // วันที่ออกบิลบนใบแจ้งหนี้ผู้เช่า (วันสร้างบิล — ยังไม่เก็บวันเผยแพร่ ดู After Launch AL-15)
    createdAt?: Date;
    meter: IResponseMeterReading[];
    invoiceItems: IResponseInvoiceItem[];
    // undefined = ห้องยังไม่มีใบแจ้งหนี้ (unbilled), null = มีใบแจ้งหนี้แต่ยังไม่มีสลิป
    slip?: IResponseInvoiceSlip | null;
}

export interface IResponseBillingCyclePeriod {
    id?: string;
    status?: z.infer<typeof BillStatusSchema>;
    totalAmount: number;
    startDate?: Date;
    endDate?: Date;
    dueDate?: Date;
    cycleMonth?: number;
    cycleYear?: number;
    invoice: IResponseInvoiceDetail[];
}

export const BillingCycleFindByPeriodSchema = z.object({
    workSpaceId: z.string().optional(),
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000),
});
export type BillingCycleFindByPeriodCommand = z.infer<typeof BillingCycleFindByPeriodSchema>;

export const BillingCyclePeriodPreviewSchema = z.object({
    workSpaceId: z.string().optional(),
    cycleMonth: z.coerce.number().int().min(1).max(12),
    cycleYear: z.coerce.number().int().min(2000),
});
export type BillingCyclePeriodPreviewCommand = z.infer<typeof BillingCyclePeriodPreviewSchema>;

export interface IResponseBillingCyclePeriodPreview {
    startDate: Date;
    endDate: Date;
}

// บิลร่างที่ใช้ข้อมูลเก่าของเดือน (อ่าน / สร้างใหม่) — docs/fix/billing/rate-change-flow.md Rule E/H
export const BillingCycleMonthSchema = z.object({
    workSpaceId: z.string().min(1),
    cycleMonth: z.coerce.number<number>().int().min(1).max(12),
    cycleYear: z.coerce.number<number>().int().min(2000),
});
export type BillingCycleMonthCommand = z.infer<typeof BillingCycleMonthSchema>;
