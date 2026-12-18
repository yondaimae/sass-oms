import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {ITransactionClient, prisma} from "@/server/share/libs/prisma";
import {SlipPrismaRepository} from "@/server/billing/infrastructure/prisma/slip.prisma.repository";
import {InvoicePrismaRepository} from "@/server/billing/infrastructure/prisma/invoice.prisma.repository";
import {storagePublicService} from "@/server/storage/di/storagePublic.container";
import {SlipCreateOrchestrator} from "@/server/billing/applications/slip-create/slipCreate.orchestrator";
import {SlipCreateUseCase} from "@/server/billing/applications/slip-create/slipCreate.usecase";
import {SlipListOrchestrator} from "@/server/billing/applications/slip-list/slipList.orchestrator";
import {SlipListUseCase} from "@/server/billing/applications/slip-list/slipList.usecase";
import {SlipUpdateOrchestrator} from "@/server/billing/applications/slip-update/slipUpdate.orchestrator";
import {SlipUpdateUseCase} from "@/server/billing/applications/slip-update/slipUpdate.usecase";
import {SlipDeleteOrchestrator} from "@/server/billing/applications/slip-delete/slipDelete.orchestrator";
import {SlipDeleteUseCase} from "@/server/billing/applications/slip-delete/slipDelete.usecase";
import {InvoiceConfirmPaymentOrchestrator} from "@/server/billing/applications/invoice-confirm-payment/invoiceConfirmPayment.orchestrator";
import {InvoiceConfirmPaymentUseCase} from "@/server/billing/applications/invoice-confirm-payment/invoiceConfirmPayment.usecase";
import {PrismaUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/prisma-unit-of-work.factory";

export const slipContainer = () => {
    const logger = new WinstonLogger();
    const slipRepository = new SlipPrismaRepository(prisma);
    const invoiceRepository = new InvoicePrismaRepository(prisma);
    const storageRepository = storagePublicService();

    const slipCreateOrchestrator = new SlipCreateOrchestrator(slipRepository, invoiceRepository);
    const slipCreateUseCase = new SlipCreateUseCase(slipCreateOrchestrator, logger);

    const slipListOrchestrator = new SlipListOrchestrator(slipRepository, storageRepository);
    const slipListUseCase = new SlipListUseCase(slipListOrchestrator, logger);

    const slipUpdateOrchestrator = new SlipUpdateOrchestrator(slipRepository, storageRepository, invoiceRepository);
    const slipUpdateUseCase = new SlipUpdateUseCase(slipUpdateOrchestrator, logger);

    const slipDeleteOrchestrator = new SlipDeleteOrchestrator(slipRepository, storageRepository);
    const slipDeleteUseCase = new SlipDeleteUseCase(slipDeleteOrchestrator, logger);

    // บิล PAID + สลิป ใน tx เดียว (docs/fix/billing/confirm-payment-full-amount.md)
    const invoiceConfirmPaymentUseCase = new InvoiceConfirmPaymentUseCase(
        new PrismaUnitOfWorkFactory(prisma),
        (tx: ITransactionClient) => new InvoiceConfirmPaymentOrchestrator(new InvoicePrismaRepository(tx), new SlipPrismaRepository(tx)),
        logger,
    );

    return {
        invoiceConfirmPaymentUseCase,
        slipCreateUseCase,
        slipListUseCase,
        slipUpdateUseCase,
        slipDeleteUseCase,
        storageRepository,
    };
};
