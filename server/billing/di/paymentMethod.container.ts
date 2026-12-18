import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {PaymentMethodPrismaRepository} from "@/server/billing/infrastructure/prisma/paymentMethod.prisma.repository";
import {storagePublicService} from "@/server/storage/di/storagePublic.container";
import {
    PaymentMethodCreateOrchestrator
} from "@/server/billing/applications/payment-method-create/paymentMethodCreate.orchestrator";
import {
    PaymentMethodCreateUseCase
} from "@/server/billing/applications/payment-method-create/paymentMethodCreate.usecase";
import {
    PaymentMethodListOrchestrator
} from "@/server/billing/applications/payment-method-list/paymentMethodList.orchestrator";
import {PaymentMethodListUseCase} from "@/server/billing/applications/payment-method-list/paymentMethodList.usecase";
import {
    PaymentMethodUpdateOrchestrator
} from "@/server/billing/applications/payment-method-update/paymentMethodUpdate.orchestrator";
import {
    PaymentMethodUpdateUseCase
} from "@/server/billing/applications/payment-method-update/paymentMethodUpdate.usecase";
import {
    PaymentMethodDeleteOrchestrator
} from "@/server/billing/applications/payment-method-delete/paymentMethodDelete.orchestrator";
import {
    PaymentMethodDeleteUseCase
} from "@/server/billing/applications/payment-method-delete/paymentMethodDelete.usecase";
import {PaymentSetupSettingPrismaRepository} from "@/server/billing/infrastructure/prisma/paymentSetupSetting.prisma.repository";
import {PaymentSetupSkipOrchestrator} from "@/server/billing/applications/payment-setup-skip/paymentSetupSkip.orchestrator";
import {PaymentSetupSkipUseCase} from "@/server/billing/applications/payment-setup-skip/paymentSetupSkip.usecase";

export const paymentMethodContainer = () => {
    const logger = new WinstonLogger();
    const paymentMethodRepository = new PaymentMethodPrismaRepository(prisma);
    const storageRepository = storagePublicService();

    const paymentMethodCreateOrchestrator = new PaymentMethodCreateOrchestrator(paymentMethodRepository);
    const paymentMethodCreateUseCase = new PaymentMethodCreateUseCase(paymentMethodCreateOrchestrator, logger);

    const paymentMethodListOrchestrator = new PaymentMethodListOrchestrator(paymentMethodRepository, storageRepository);
    const paymentMethodListUseCase = new PaymentMethodListUseCase(paymentMethodListOrchestrator, logger);

    const paymentMethodUpdateOrchestrator = new PaymentMethodUpdateOrchestrator(paymentMethodRepository, storageRepository);
    const paymentMethodUpdateUseCase = new PaymentMethodUpdateUseCase(paymentMethodUpdateOrchestrator, logger);

    const paymentMethodDeleteOrchestrator = new PaymentMethodDeleteOrchestrator(paymentMethodRepository, storageRepository);
    const paymentMethodDeleteUseCase = new PaymentMethodDeleteUseCase(paymentMethodDeleteOrchestrator, logger);

    const paymentSetupSkipOrchestrator = new PaymentSetupSkipOrchestrator(new PaymentSetupSettingPrismaRepository(prisma));
    const paymentSetupSkipUseCase = new PaymentSetupSkipUseCase(paymentSetupSkipOrchestrator, logger);

    return {
        paymentMethodCreateUseCase,
        paymentSetupSkipUseCase,
        paymentMethodListUseCase,
        paymentMethodUpdateUseCase,
        paymentMethodDeleteUseCase,
        storageRepository,
    };
};
