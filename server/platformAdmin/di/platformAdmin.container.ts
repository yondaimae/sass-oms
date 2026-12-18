import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {PlatformAdminPrismaRepository} from "@/server/platformAdmin/infrastructure/prisma/platformAdmin.prisma.repository";
import {PlatformAdminCheckOrchestrator} from "@/server/platformAdmin/applications/platform-admin-check/platformAdminCheck.orchestrator";
import {PlatformAdminStatusOrchestrator} from "@/server/platformAdmin/applications/platform-admin-status/platformAdminStatus.orchestrator";
import {PlatformAdminStatusUseCase} from "@/server/platformAdmin/applications/platform-admin-status/platformAdminStatus.usecase";
import {PlatformAdminCheckUseCase} from "@/server/platformAdmin/applications/platform-admin-check/platformAdminCheck.usecase";
import {PlatformPaymentSettingPrismaRepository} from "@/server/platformAdmin/infrastructure/prisma/platformPaymentSetting.prisma.repository";
import {PlatformPaymentSettingReadOrchestrator} from "@/server/platformAdmin/applications/platform-payment-setting-read/platformPaymentSettingRead.orchestrator";
import {PlatformPaymentSettingReadUseCase} from "@/server/platformAdmin/applications/platform-payment-setting-read/platformPaymentSettingRead.usecase";
import {PlatformPaymentSettingUpdateOrchestrator} from "@/server/platformAdmin/applications/platform-payment-setting-update/platformPaymentSettingUpdate.orchestrator";
import {PlatformPaymentSettingUpdateUseCase} from "@/server/platformAdmin/applications/platform-payment-setting-update/platformPaymentSettingUpdate.usecase";

export const platformAdminContainer = () => {
    const logger = new WinstonLogger();
    const platformAdminRepository = new PlatformAdminPrismaRepository(prisma);

    const platformAdminCheckOrchestrator = new PlatformAdminCheckOrchestrator(platformAdminRepository);
    const platformAdminCheckUseCase = new PlatformAdminCheckUseCase(platformAdminCheckOrchestrator, logger);

    const platformAdminStatusOrchestrator = new PlatformAdminStatusOrchestrator(platformAdminRepository);
    const platformAdminStatusUseCase = new PlatformAdminStatusUseCase(platformAdminStatusOrchestrator, logger);

    const platformPaymentSettingRepository = new PlatformPaymentSettingPrismaRepository(prisma);
    const platformPaymentSettingReadUseCase = new PlatformPaymentSettingReadUseCase(
        new PlatformPaymentSettingReadOrchestrator(platformPaymentSettingRepository), logger);
    const platformPaymentSettingUpdateUseCase = new PlatformPaymentSettingUpdateUseCase(
        new PlatformPaymentSettingUpdateOrchestrator(platformPaymentSettingRepository), logger);

    return {platformAdminCheckUseCase, platformAdminStatusUseCase, platformPaymentSettingReadUseCase, platformPaymentSettingUpdateUseCase};
};
