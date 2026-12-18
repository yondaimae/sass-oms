import {
    IPlatformPaymentSettingRepository,
    PLATFORM_PAYMENT_SETTING_FIELDS,
    PlatformPaymentSetting,
    PlatformPaymentSettingField,
} from "@/server/platformAdmin/domain/repositories/platformPaymentSetting.repository";
import {PlatformPaymentSettingUpdateCommand} from "@/server/platformAdmin/applications/dto/platformPaymentSetting.dto";
import {stripPromptPaySeparators} from "@/server/share/libs/promptPay";

const toNullable = (value: string) => value.trim() === '' ? null : value.trim();

export class PlatformPaymentSettingUpdateOrchestrator {
    constructor(private readonly platformPaymentSettingRepository: IPlatformPaymentSettingRepository) {
    }

    // คืนแค่ชื่อ field ที่เปลี่ยน (ไม่คืนค่า) — use case เอาไป log ได้โดยไม่มีเลขบัญชี/พร้อมเพย์หลุดลง AuditLog
    async execute(command: PlatformPaymentSettingUpdateCommand): Promise<{ changedFields: PlatformPaymentSettingField[] }> {
        const promptPayId = toNullable(command.promptPayId);
        const setting: PlatformPaymentSetting = {
            accountName: toNullable(command.accountName),
            bankName: toNullable(command.bankName),
            accountNumber: toNullable(command.accountNumber),
            promptPayId: promptPayId === null ? null : stripPromptPaySeparators(promptPayId),
            lineOaUrl: toNullable(command.lineOaUrl),
            sellerBrandName: toNullable(command.sellerBrandName),
            sellerLegalName: toNullable(command.sellerLegalName),
            sellerAddress: toNullable(command.sellerAddress),
            sellerEmail: toNullable(command.sellerEmail)?.toLowerCase() ?? null,
            sellerLineId: toNullable(command.sellerLineId),
        };
        const before = await this.platformPaymentSettingRepository.find();
        await this.platformPaymentSettingRepository.save(setting, command.actorId);
        return {
            changedFields: PLATFORM_PAYMENT_SETTING_FIELDS.filter((field) => (before?.[field] ?? null) !== setting[field]),
        };
    }
}
