import {SetupCompleteGuard} from "@/server/billing/applications/setup-complete-guard/setupCompleteGuard.service";
import {createOnboardingChecklistReader} from "@/server/billing/di/onboardingChecklist.container";
import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {InvoicePrismaRepository} from "@/server/billing/infrastructure/prisma/invoice.prisma.repository";
import {prisma} from "@/server/share/libs/prisma";
import {InvoiceListOrchestrator} from "@/server/billing/applications/invoice-list/invoiceList.orchestrator";
import {InvoiceListUseCase} from "@/server/billing/applications/invoice-list/invoiceList.usecase";
import {
    InvoiceMarkPaidOrchestrator
} from "@/server/billing/applications/invoice-mark-paid/invoiceMarkPaid.orchestrator";
import {InvoiceMarkPaidUseCase} from "@/server/billing/applications/invoice-mark-paid/invoiceMarkPaid.usecase";
import {
    InvoicePublishOrchestrator
} from "@/server/billing/applications/invoice-publish/invoicePublish.orchestrator";
import {InvoicePublishUseCase} from "@/server/billing/applications/invoice-publish/invoicePublish.usecase";
import {
    InvoicePreviewOrchestrator
} from "@/server/billing/applications/invoice-preview/invoicePreview.orchestrator";
import {InvoicePreviewUseCase} from "@/server/billing/applications/invoice-preview/invoicePreview.usecase";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {BillingCalculationService} from "@/server/billing/domain/services/billingCalculation.service";
import {BillingPeriodCalculationService} from "@/server/billing/domain/services/billingPeriod.service";
import {BillingConfigPrismaRepository} from "@/server/billing/infrastructure/prisma/billingConfig.prisma.repository";
import {
    InvoiceBatchCreateOrchestrator
} from "@/server/billing/applications/invoice-batch-create/invoiceBatchCreate.orchestrator";
import {InvoiceBatchCreateUseCase} from "@/server/billing/applications/invoice-batch-create/invoiceBatchCreate.usecase";
import {InvoiceDeleteOrchestrator} from "@/server/billing/applications/invoice-delete/invoiceDelete.orchestrator";
import {InvoiceDeleteUseCase} from "@/server/billing/applications/invoice-delete/invoiceDelete.usecase";
import {InvoiceDraftExistsOrchestrator} from "@/server/billing/applications/invoice-draft-exists/invoiceDraftExists.orchestrator";
import {InvoiceDraftExistsUseCase} from "@/server/billing/applications/invoice-draft-exists/invoiceDraftExists.usecase";
import {
    InvoiceRegenerateOrchestrator
} from "@/server/billing/applications/invoice-regenerate/invoiceRegenerate.orchestrator";
import {InvoiceRegenerateUseCase} from "@/server/billing/applications/invoice-regenerate/invoiceRegenerate.usecase";
import {
    InvoiceItemReviseOrchestrator
} from "@/server/billing/applications/invoice-item-revise/invoiceItemRevise.orchestrator";
import {InvoiceItemReviseUseCase} from "@/server/billing/applications/invoice-item-revise/invoiceItemRevise.usecase";
import {
    MeterInvoiceReviseStrategy
} from "@/server/billing/applications/invoice-item-revise/strategies/meterRevise.strategy";
import {
    AdjustmentInvoiceReviseStrategy
} from "@/server/billing/applications/invoice-item-revise/strategies/adjustmentRevise.strategy";
import {
    SpecialChargeInvoiceReviseStrategy
} from "@/server/billing/applications/invoice-item-revise/strategies/specialChargeRevise.strategy";
import {
    RoomSubscriptionInvoiceReviseStrategy
} from "@/server/billing/applications/invoice-item-revise/strategies/roomSubscriptionRevise.strategy";
import {meterReadingPublicService} from "@/server/meter/di/meterReadingPublic.container";
import {AdjustmentPrismaRepository} from "@/server/billing/infrastructure/prisma/adjustment.prisma.repository";
import {SpecialChargePrismaRepository} from "@/server/billing/infrastructure/prisma/specialCharge.prisma.repository";
import {RoomSubscriptionPrismaRepository} from "@/server/billing/infrastructure/prisma/roomSubscription.prisma.repository";
import {PrismaUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/prisma-unit-of-work.factory";
import {ITransactionClient} from "@/server/share/libs/prisma";
import {invoiceStaleDraftCheck} from "@/server/billing/di/invoiceStaleDraftCheck.container";
import {
    InvoiceStaleDraftRecreateOrchestrator
} from "@/server/billing/applications/invoice-stale-draft-recreate/invoiceStaleDraftRecreate.orchestrator";
import {
    InvoiceStaleDraftRecreateUseCase
} from "@/server/billing/applications/invoice-stale-draft-recreate/invoiceStaleDraftRecreate.usecase";

export const invoiceContainer = () => {
    const logger = new WinstonLogger();
    const invoicePrismaRepository = new InvoicePrismaRepository(prisma);
    const billingCyclePrismaRepository = new BillingCyclePrismaRepository(prisma);
    const billingCalculationService = new BillingCalculationService();
    const billingPeriodCalculationService = new BillingPeriodCalculationService();
    const billingConfigRepository = new BillingConfigPrismaRepository(prisma);
    // read-only findByCycle — client default (prisma) ตามที่ meterReadingPublic.container.ts:27-31 อธิบายไว้
    // (ไม่ใช่ tx เพราะ 3 orchestrator ด้านล่างนี้ query ก่อนเปิด transaction ใดๆ) ดู
    // docs/fix/billing/generation-and-revise-integrity.md Fix 2
    const meterReadingRepository = meterReadingPublicService();
    // ห้อง + ค่าเช่า/สถานะห้องของบิล ผ่าน RoomPublicService (phase 5b) — อ่านอย่างเดียว ไม่ต้องอยู่ใน tx ของ unit of work
    const roomRepository = roomPublicService();

    const invoiceListOrchestrator = new InvoiceListOrchestrator(invoicePrismaRepository);
    const invoiceListUseCase = new InvoiceListUseCase(invoiceListOrchestrator, logger);

    // markPaid รันใน tx ของ Unit of Work (บิล + event + ปิดรอบ) — docs/fix/billing/confirm-payment-full-amount.md
    const invoiceMarkPaidUseCase = new InvoiceMarkPaidUseCase(
        new PrismaUnitOfWorkFactory(prisma),
        (tx: ITransactionClient) => new InvoiceMarkPaidOrchestrator(new InvoicePrismaRepository(tx)),
        logger,
    );

    const staleDraftCheck = invoiceStaleDraftCheck();
    const invoiceStaleDraftRecreateUseCase = new InvoiceStaleDraftRecreateUseCase(
        new InvoiceStaleDraftRecreateOrchestrator(staleDraftCheck, billingCyclePrismaRepository),
        logger,
    );
    const invoicePublishOrchestrator = new InvoicePublishOrchestrator(invoicePrismaRepository, billingCyclePrismaRepository, staleDraftCheck);
    const invoicePublishUseCase = new InvoicePublishUseCase(invoicePublishOrchestrator, logger);

    const invoicePreviewOrchestrator = new InvoicePreviewOrchestrator(
        billingCyclePrismaRepository,
        invoicePrismaRepository,
        billingCalculationService,
        meterReadingRepository,
        roomRepository,
    );
    const invoicePreviewUseCase = new InvoicePreviewUseCase(invoicePreviewOrchestrator, logger);

    // BR-40 — ออกบิลได้เมื่อตั้งค่าครั้งแรกครบ (checklist สด ไม่ผ่าน cache)
    const setupCompleteGuard = new SetupCompleteGuard(createOnboardingChecklistReader());
    const invoiceBatchCreateOrchestrator = new InvoiceBatchCreateOrchestrator(
        billingCyclePrismaRepository,
        invoicePrismaRepository,
        billingCalculationService,
        billingConfigRepository,
        billingPeriodCalculationService,
        meterReadingRepository,
        roomRepository,
        setupCompleteGuard,
    );
    const invoiceBatchCreateUseCase = new InvoiceBatchCreateUseCase(invoiceBatchCreateOrchestrator, logger);

    const invoiceDeleteUseCase = new InvoiceDeleteUseCase(new InvoiceDeleteOrchestrator(invoicePrismaRepository), logger);
    const invoiceDraftExistsUseCase = new InvoiceDraftExistsUseCase(new InvoiceDraftExistsOrchestrator(invoicePrismaRepository), logger);

    const invoiceRegenerateOrchestrator = new InvoiceRegenerateOrchestrator(
        billingCyclePrismaRepository,
        invoicePrismaRepository,
        billingCalculationService,
        billingConfigRepository,
        meterReadingRepository,
        roomRepository,
        setupCompleteGuard,
    );
    const invoiceRegenerateUseCase = new InvoiceRegenerateUseCase(invoiceRegenerateOrchestrator, logger);

    // Unit of Work — ผูก InvoicePrismaRepository และ MeterRecordPrismaRepository (คนละ domain) กับ tx
    // เดียวกันต่อการเรียกแต่ละครั้ง ทำให้ MeterReading write + InvoiceItem/Invoice/BillingCycle write เป็น
    // $transaction เดียวกันจริงๆ แทนที่จะให้ InvoicePrismaRepository เปิด $transaction ของตัวเอง (ดู
    // docs/feature/billing/plan-adjust-invoice.md หัวข้อ "Unit of Work")
    const unitOfWorkFactory = new PrismaUnitOfWorkFactory(prisma);
    const invoiceItemReviseOrchestratorFactory = (tx: ITransactionClient): InvoiceItemReviseOrchestrator => {
        const txInvoiceRepository = new InvoicePrismaRepository(tx);
        // Public Service (Cross-Domain DI) — meterReadingPublicService(tx) builds MeterRecordPrismaRepository
        // bound to this same tx internally, so the MeterReading write stays atomic with the
        // InvoiceItem/Invoice/BillingCycle write below, while still going through meter's own
        // MeterRecordReviseCorrectionUseCase for audit logging (see docs/fix/endpoint-gap.md Task 3).
        const txMeterRecordReviseRepository = meterReadingPublicService(tx);
        const meterInvoiceReviseStrategy = new MeterInvoiceReviseStrategy(txMeterRecordReviseRepository);
        // Adjustment อยู่ domain เดียวกับ billing อยู่แล้ว — ไม่ต้องใช้ Cross-Domain DI Contract, ต่อกับ
        // IAdjustmentRepository ตรงๆ ได้เลย (ดู docs/feature/billing/edit-invoice-adjustment.md ข้อ 7.6-7.7)
        const txAdjustmentRepository = new AdjustmentPrismaRepository(tx);
        const adjustmentInvoiceReviseStrategy = new AdjustmentInvoiceReviseStrategy(txAdjustmentRepository);
        // SpecialCharge อยู่ domain เดียวกับ billing เหมือนกัน — ไม่ต้องใช้ Cross-Domain DI Contract (ดู
        // docs/feature/billing/edit-invoice-special-charge.md ข้อ P1.2)
        const txSpecialChargeRepository = new SpecialChargePrismaRepository(tx);
        const specialChargeInvoiceReviseStrategy = new SpecialChargeInvoiceReviseStrategy(txSpecialChargeRepository);
        // RoomSubscription อยู่ domain เดียวกับ billing เหมือนกัน — ไม่ต้องใช้ Cross-Domain DI Contract (ดู
        // docs/feature/billing/edit-invoice-room-subscription.md ข้อ 4.6)
        const txRoomSubscriptionRepository = new RoomSubscriptionPrismaRepository(tx);
        const roomSubscriptionInvoiceReviseStrategy = new RoomSubscriptionInvoiceReviseStrategy(txRoomSubscriptionRepository);
        return new InvoiceItemReviseOrchestrator(txInvoiceRepository, {
            UTILITY: meterInvoiceReviseStrategy,
            ADJUSTMENT: adjustmentInvoiceReviseStrategy,
            SPECIAL_CHARGE: specialChargeInvoiceReviseStrategy,
            SUBSCRIPTION: roomSubscriptionInvoiceReviseStrategy,
        }, roomRepository);
    };
    // billingCyclePrismaRepository (bound กับ prisma เฉยๆ) resolve cycleInfo ก่อนเปิด transaction แทนที่จะให้
    // orchestrator query เองข้างในผ่าน client คนละตัวกับ tx — ดู
    // docs/fix/billing/generation-and-revise-integrity.md Fix 3
    const invoiceItemReviseUseCase = new InvoiceItemReviseUseCase(unitOfWorkFactory, invoiceItemReviseOrchestratorFactory, logger, billingCyclePrismaRepository);

    return {
        invoiceListUseCase,
        invoiceMarkPaidUseCase,
        invoicePublishUseCase,
        invoiceStaleDraftRecreateUseCase,
        invoicePreviewUseCase,
        invoiceBatchCreateUseCase,
        invoiceDeleteUseCase,
        invoiceDraftExistsUseCase,
        invoiceRegenerateUseCase,
        invoiceItemReviseUseCase,
    };
};
