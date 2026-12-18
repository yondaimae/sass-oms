import {
    IPlatformPaymentSettingRepository,
    PlatformPaymentSetting,
} from "@/server/platformAdmin/domain/repositories/platformPaymentSetting.repository";

export class PlatformPaymentSettingReadOrchestrator {
    constructor(private readonly platformPaymentSettingRepository: IPlatformPaymentSettingRepository) {
    }

    async execute(): Promise<PlatformPaymentSetting | null> {
        return this.platformPaymentSettingRepository.find();
    }
}
