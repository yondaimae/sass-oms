import {z} from "zod";
import {MessageKeyMap} from "@/messages";
import {isValidPromptPayId} from "@/server/share/libs/promptPay";

// ช่องทางรับเงินค่าแผนของแพลตฟอร์ม (APP-01) — ทุกช่องไม่บังคับ (เว้นว่าง = ไม่ใช้) ค่าว่าง → null ทำที่ orchestrator
// ดู docs/feature/launch/phase1-sales-launch.md § 2
const HTTPS_URL_PATTERN = /^https:\/\/\S+$/;

export const PlatformPaymentSettingUpdateSchema = z.object({
    accountName: z.string().trim().max(200),
    bankName: z.string().trim().max(100),
    accountNumber: z.string().trim().max(30),
    promptPayId: z.string().trim().refine(
        (value) => value === '' || isValidPromptPayId(value),
        {message: MessageKeyMap.validate.invalidPromptPayId},
    ),
    lineOaUrl: z.string().trim().max(500).refine(
        (value) => value === '' || HTTPS_URL_PATTERN.test(value),
        {message: MessageKeyMap.validate.invalidHttpsUrl},
    ),
    // ผู้ขายบนใบเสร็จรับเงิน — ไม่บังคับที่ฟอร์ม แต่อนุมัติการซื้อแผนไม่ได้จนกว่าจะครบ (D5) docs/feature/tenant/plan-purchase-receipt.md
    sellerBrandName: z.string().trim().max(100, MessageKeyMap.validate.textMaxLength),
    sellerLegalName: z.string().trim().max(200, MessageKeyMap.validate.textMaxLength),
    sellerAddress: z.string().trim().max(500, MessageKeyMap.validate.textMaxLength),
    sellerEmail: z.string().trim().max(200).refine(
        (value) => value === '' || z.email().safeParse(value).success,
        {message: MessageKeyMap.validate.invalidEmail},
    ),
    sellerLineId: z.string().trim().max(100, MessageKeyMap.validate.textMaxLength),
});

export type PlatformPaymentSettingUpdateInput = z.infer<typeof PlatformPaymentSettingUpdateSchema>;

export type PlatformPaymentSettingUpdateCommand = PlatformPaymentSettingUpdateInput & { actorId: string };
