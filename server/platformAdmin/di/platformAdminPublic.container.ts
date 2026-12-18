import {profilePublicService} from "@/server/users/di/profilePublic.container";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {PlatformAdminPrismaRepository} from "@/server/platformAdmin/infrastructure/prisma/platformAdmin.prisma.repository";
import {
    PlatformAdminListContactsOrchestrator,
} from "@/server/platformAdmin/applications/platform-admin-list-contacts/platformAdminListContacts.orchestrator";
import {
    PlatformAdminListContactsUseCase,
} from "@/server/platformAdmin/applications/platform-admin-list-contacts/platformAdminListContacts.usecase";
import {PlatformAdminPublicService} from "@/server/platformAdmin/infrastructure/services/platformAdminPublic.service";
import {PlatformPaymentSettingPrismaRepository} from "@/server/platformAdmin/infrastructure/prisma/platformPaymentSetting.prisma.repository";
import {
    PlatformPaymentSettingReadOrchestrator,
} from "@/server/platformAdmin/applications/platform-payment-setting-read/platformPaymentSettingRead.orchestrator";
import {
    PlatformPaymentSettingReadUseCase,
} from "@/server/platformAdmin/applications/platform-payment-setting-read/platformPaymentSettingRead.usecase";

export const platformAdminPublicService = () => {
    const logger = new WinstonLogger();
    const platformAdminRepository = new PlatformAdminPrismaRepository(prisma);
    const listContactsUseCase = new PlatformAdminListContactsUseCase(
        new PlatformAdminListContactsOrchestrator(platformAdminRepository, profilePublicService()),
        logger,
    );
    const paymentSettingReadUseCase = new PlatformPaymentSettingReadUseCase(
        new PlatformPaymentSettingReadOrchestrator(new PlatformPaymentSettingPrismaRepository(prisma)),
        logger,
    );
    return new PlatformAdminPublicService(listContactsUseCase, paymentSettingReadUseCase);
};
