import {z} from "zod";
import {RequestListSchema} from "@/server/share/zod/schema";
import {ResponseListCommand} from "@/server/share/dto/share.dto";
import {MessageKeyMap} from "@/messages";
import {isValidPromptPayId} from "@/server/share/libs/promptPay";
import {isThaiQrPayload} from "@/server/billing/domain/services/thaiQrPayload.service";

export const PaymentMethodTypeSchema = z.enum(['PROMPTPAY_QR', 'BANK_TRANSFER']);

// QR ของแต่ละประเภทมาจากแหล่งเดียว: PROMPTPAY_QR → generate จาก promptPayId, BANK_TRANSFER → qrPayload ที่ถอดจากรูป QR
// ของธนาคาร — ไม่รับไฟล์รูป QR (qrImage*) จาก client อีก (zod strip ทิ้ง) ดู docs/fix/billing/payment-method-qr-rules.md
export const PaymentMethodSchema = z.object({
    id: z.string().optional(),
    workSpaceId: z.string().optional(),
    type: PaymentMethodTypeSchema,
    label: z.string().min(1, 'validate.required'),
    promptPayId: z.string().trim().optional().nullable(),
    qrPayload: z.string().trim().optional().nullable(),
    bankName: z.string().optional().nullable(),
    accountName: z.string().optional().nullable(),
    accountNumber: z.string().optional().nullable(),
    isActive: z.boolean().default(true),
    sortOrder: z.number().int().default(0),
}).superRefine((data, ctx) => {
    if (data.type === 'PROMPTPAY_QR') {
        if (!data.promptPayId) {
            ctx.addIssue({code: 'custom', message: MessageKeyMap.validate.required, path: ['promptPayId']});
        } else if (!isValidPromptPayId(data.promptPayId)) {
            ctx.addIssue({code: 'custom', message: MessageKeyMap.validate.invalidPromptPayId, path: ['promptPayId']});
        }
    }
    if (data.type === 'BANK_TRANSFER') {
        if (!data.bankName) {
            ctx.addIssue({code: 'custom', message: MessageKeyMap.validate.required, path: ['bankName']});
        }
        if (!data.accountNumber) {
            ctx.addIssue({code: 'custom', message: MessageKeyMap.validate.required, path: ['accountNumber']});
        }
        if (!data.qrPayload) {
            ctx.addIssue({code: 'custom', message: MessageKeyMap.validate.required, path: ['qrPayload']});
        } else if (!isThaiQrPayload(data.qrPayload)) {
            ctx.addIssue({code: 'custom', message: MessageKeyMap.validate.invalidThaiQr, path: ['qrPayload']});
        }
    }
});
export type PaymentMethodCommand = z.infer<typeof PaymentMethodSchema>;

export const PaymentMethodFilterSchema = z.object({
    workSpaceId: z.string().min(1),
    type: PaymentMethodTypeSchema.optional(),
    label: z.string().optional(),
});
export const RequestListPaymentMethodSchema = RequestListSchema(PaymentMethodFilterSchema);
export type RequestListPaymentMethodCommand = z.infer<typeof RequestListPaymentMethodSchema>;

export interface IResponsePaymentMethod {
    id?: string;
    workSpaceId?: string;
    type: 'PROMPTPAY_QR' | 'BANK_TRANSFER';
    label: string;
    qrImageUrl?: string | null;
    qrImagePath?: string | null;
    qrImageBucket?: string | null;
    promptPayId?: string | null;
    qrPayload?: string | null;
    bankName?: string | null;
    accountName?: string | null;
    accountNumber?: string | null;
    isActive: boolean;
    sortOrder: number;
    createdAt?: Date;
}

export interface IResponseListPaymentMethod extends ResponseListCommand {
    data: IResponsePaymentMethod[];
}

// K9-1 — ข้ามขั้นช่องทางชำระเงิน (ไม่รับ input จาก client — workspace/actor มาจาก context เสมอ)
export const PaymentSetupSkipSchema = z.object({
    workSpaceId: z.string().min(1),
    actorId: z.string().optional(),
});
export type PaymentSetupSkipCommand = z.infer<typeof PaymentSetupSkipSchema>;
