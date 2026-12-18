import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {TenantPrismaRepository} from "@/server/tenant/infrastructure/prisma/tenant.prisma.repository";
import {
    TenantPlanUpdateOrchestrator
} from "@/server/tenant/applications/tenant-plan-update/tenantPlanUpdate.orchestrator";
import {TenantPlanUpdateUseCase} from "@/server/tenant/applications/tenant-plan-update/tenantPlanUpdate.usecase";
import {
    TenantPlanPurchaseOrchestrator
} from "@/server/tenant/applications/tenant-plan-purchase/tenantPlanPurchase.orchestrator";
import {TenantPlanPurchaseUseCase} from "@/server/tenant/applications/tenant-plan-purchase/tenantPlanPurchase.usecase";
import {TenantPlanListOrchestrator} from "@/server/tenant/applications/tenant-plan-list/tenantPlanList.orchestrator";
import {TenantPlanListUseCase} from "@/server/tenant/applications/tenant-plan-list/tenantPlanList.usecase";
import {
    TenantSummaryReadOrchestrator
} from "@/server/tenant/applications/tenant-summary-read/tenantSummaryRead.orchestrator";
import {TenantSummaryReadUseCase} from "@/server/tenant/applications/tenant-summary-read/tenantSummaryRead.usecase";
import {storagePublicService} from "@/server/storage/di/storagePublic.container";
import {MenuPrismaRepository} from "@/server/tenant/infrastructure/prisma/menu.prisma.repository";
import {MenuAccessService} from "@/server/tenant/domain/services/menuAccess.service";
import {MenuListOrchestrator} from "@/server/tenant/applications/menu-list/menuList.orchestrator";
import {MenuListUseCase} from "@/server/tenant/applications/menu-list/menuList.usecase";
import {rolePermissionPublicService} from "@/server/users/di/rolePermissionPublic.container";
import {profilePublicService} from "@/server/users/di/profilePublic.container";
import {createEventBus} from "@/server/share/events/eventBus.factory";
import {planPurchaseNotificationHandlers} from "@/server/notification/di/notificationHandlers.container";
import {PLAN_PURCHASE_SUBMITTED_EVENT} from "@/server/tenant/domain/events/planPurchaseSubmitted.event";
import {PLAN_PURCHASE_REVIEWED_EVENT} from "@/server/tenant/domain/events/planPurchaseReviewed.event";
import {TenantPlanPurchaseCancelOrchestrator} from "@/server/tenant/applications/tenant-plan-purchase-cancel/tenantPlanPurchaseCancel.orchestrator";
import {TenantPlanPurchaseCancelUseCase} from "@/server/tenant/applications/tenant-plan-purchase-cancel/tenantPlanPurchaseCancel.usecase";
import {TenantPlanPurchaseHistoryListOrchestrator} from "@/server/tenant/applications/tenant-plan-purchase-history-list/tenantPlanPurchaseHistoryList.orchestrator";
import {TenantPlanPurchaseHistoryListUseCase} from "@/server/tenant/applications/tenant-plan-purchase-history-list/tenantPlanPurchaseHistoryList.usecase";
import {TenantPlanPurchaseSlipReadOrchestrator} from "@/server/tenant/applications/tenant-plan-purchase-slip-read/tenantPlanPurchaseSlipRead.orchestrator";
import {TenantPlanPurchaseSlipReadUseCase} from "@/server/tenant/applications/tenant-plan-purchase-slip-read/tenantPlanPurchaseSlipRead.usecase";
import {
    TenantPlanPurchaseApproveOrchestrator
} from "@/server/tenant/applications/tenant-plan-purchase-approve/tenantPlanPurchaseApprove.orchestrator";
import {
    TenantPlanPurchaseApproveUseCase
} from "@/server/tenant/applications/tenant-plan-purchase-approve/tenantPlanPurchaseApprove.usecase";
import {
    TenantPlanPurchaseRejectOrchestrator
} from "@/server/tenant/applications/tenant-plan-purchase-reject/tenantPlanPurchaseReject.orchestrator";
import {
    TenantPlanPurchaseRejectUseCase
} from "@/server/tenant/applications/tenant-plan-purchase-reject/tenantPlanPurchaseReject.usecase";
import {
    TenantPlanPurchaseReviewListOrchestrator
} from "@/server/tenant/applications/tenant-plan-purchase-review-list/tenantPlanPurchaseReviewList.orchestrator";
import {
    TenantPlanPurchaseReviewListUseCase
} from "@/server/tenant/applications/tenant-plan-purchase-review-list/tenantPlanPurchaseReviewList.usecase";
import {
    TenantPlanPurchaseLatestReadOrchestrator
} from "@/server/tenant/applications/tenant-plan-purchase-latest-read/tenantPlanPurchaseLatestRead.orchestrator";
import {platformAdminPublicService} from "@/server/platformAdmin/di/platformAdminPublic.container";
import {TenantPlanPurchaseSlipAttachOrchestrator} from "@/server/tenant/applications/tenant-plan-purchase-slip-attach/tenantPlanPurchaseSlipAttach.orchestrator";
import {TenantPlanPurchaseSlipAttachUseCase} from "@/server/tenant/applications/tenant-plan-purchase-slip-attach/tenantPlanPurchaseSlipAttach.usecase";
import {TenantPlanPurchaseReadOrchestrator} from "@/server/tenant/applications/tenant-plan-purchase-read/tenantPlanPurchaseRead.orchestrator";
import {TenantPlanPurchaseReadUseCase} from "@/server/tenant/applications/tenant-plan-purchase-read/tenantPlanPurchaseRead.usecase";
import {TenantSupportContactReadOrchestrator} from "@/server/tenant/applications/tenant-support-contact-read/tenantSupportContactRead.orchestrator";
import {TenantSupportContactReadUseCase} from "@/server/tenant/applications/tenant-support-contact-read/tenantSupportContactRead.usecase";
import {TenantPlanQuoteOrchestrator} from "@/server/tenant/applications/tenant-plan-quote/tenantPlanQuote.orchestrator";
import {TenantPlanQuoteUseCase} from "@/server/tenant/applications/tenant-plan-quote/tenantPlanQuote.usecase";
import {
    TenantPlanPurchaseLatestReadUseCase
} from "@/server/tenant/applications/tenant-plan-purchase-latest-read/tenantPlanPurchaseLatestRead.usecase";

import {PlanQuotaFitChecker} from "@/server/tenant/applications/plan-quota-fit/planQuotaFit.checker";
import {WorkSpacePrismaRepository} from "@/server/tenant/infrastructure/prisma/workSpace.prisma.repository";
import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {PlanReceiptPrismaRepository} from "@/server/tenant/infrastructure/prisma/planReceipt.prisma.repository";
import {TenantPlanReceiptReadOrchestrator} from "@/server/tenant/applications/tenant-plan-receipt-read/tenantPlanReceiptRead.orchestrator";
import {TenantPlanReceiptReadUseCase} from "@/server/tenant/applications/tenant-plan-receipt-read/tenantPlanReceiptRead.usecase";
import {TenantPlanReceiptAdminListOrchestrator} from "@/server/tenant/applications/tenant-plan-receipt-admin-list/tenantPlanReceiptAdminList.orchestrator";
import {TenantPlanReceiptAdminListUseCase} from "@/server/tenant/applications/tenant-plan-receipt-admin-list/tenantPlanReceiptAdminList.usecase";
import {TenantPlanReceiptVoidOrchestrator} from "@/server/tenant/applications/tenant-plan-receipt-void/tenantPlanReceiptVoid.orchestrator";
import {TenantPlanReceiptVoidUseCase} from "@/server/tenant/applications/tenant-plan-receipt-void/tenantPlanReceiptVoid.usecase";
import {TenantPlanReceiptReissueOrchestrator} from "@/server/tenant/applications/tenant-plan-receipt-reissue/tenantPlanReceiptReissue.orchestrator";
import {TenantPlanReceiptReissueUseCase} from "@/server/tenant/applications/tenant-plan-receipt-reissue/tenantPlanReceiptReissue.usecase";

export const tenantContainer = () => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const tenantRepository = new TenantPrismaRepository(prisma);
    const storageRepository = storagePublicService();
    const menuRepository = new MenuPrismaRepository(prisma);
    const rolePermissionRepository = rolePermissionPublicService();
    const eventBus = createEventBus();
    // tenant เป็นเจ้าของ event จึงเป็นคนผูก handler ของ notification (composition root) — ผู้ publish ไม่รู้จัก notification เลย
    const {planPurchaseSubmittedHandler, planPurchaseReviewedHandler} = planPurchaseNotificationHandlers();
    eventBus.subscribe(PLAN_PURCHASE_SUBMITTED_EVENT, planPurchaseSubmittedHandler);
    eventBus.subscribe(PLAN_PURCHASE_REVIEWED_EVENT, planPurchaseReviewedHandler);
    // BR-37 — นับการใช้งานทั้ง tenant (ห้องผ่าน rooms, ที่นั่งผ่าน users) เทียบโควตาแผนก่อน quote/ออกใบ
    const planQuotaFitChecker = new PlanQuotaFitChecker(
        tenantRepository, new WorkSpacePrismaRepository(prisma), roomPublicService(), profilePublicService(),
    );
    // Application Layer
    const tenantPlanUpdateOrchestrator = new TenantPlanUpdateOrchestrator(tenantRepository);
    const tenantPlanUpdateUseCase = new TenantPlanUpdateUseCase(tenantPlanUpdateOrchestrator, logger);

    // APP-18 — ออกใบสั่งซื้อ (ไม่แจ้งใคร) / แนบสลิป (แจ้งแอดมิน) / อ่านใบพร้อมช่องทางชำระ docs/feature/launch/phase1-sales-launch.md § 3
    const tenantPlanPurchaseOrchestrator = new TenantPlanPurchaseOrchestrator(tenantRepository, planQuotaFitChecker);
    const tenantPlanPurchaseUseCase = new TenantPlanPurchaseUseCase(tenantPlanPurchaseOrchestrator, logger);
    const tenantPlanPurchaseSlipAttachUseCase = new TenantPlanPurchaseSlipAttachUseCase(
        new TenantPlanPurchaseSlipAttachOrchestrator(tenantRepository, eventBus, storageRepository), logger);
    // PlatformAdminPublicService implements ทั้งช่องทางรับเงินและข้อมูลผู้ขาย (ใบเสร็จ) — อ่านค่าสดทุกครั้ง ไม่ cache
    const platformPaymentChannelRepository = platformAdminPublicService();
    const platformSellerRepository = platformPaymentChannelRepository;
    const profileContactRepository = profilePublicService();
    const planReceiptRepository = new PlanReceiptPrismaRepository(prisma);
    const tenantPlanPurchaseReadUseCase = new TenantPlanPurchaseReadUseCase(
        new TenantPlanPurchaseReadOrchestrator(
            tenantRepository, platformPaymentChannelRepository, platformSellerRepository, profileContactRepository, planReceiptRepository,
        ), logger);
    const tenantSupportContactReadUseCase = new TenantSupportContactReadUseCase(
        new TenantSupportContactReadOrchestrator(platformPaymentChannelRepository), logger);

    // อนุมัติ = ออกใบเสร็จรับเงินใน transaction เดียวกัน (ผู้ขาย/ชื่อเจ้าของ snapshot ลงใบ) docs/feature/tenant/plan-purchase-receipt.md
    const tenantPlanPurchaseApproveOrchestrator = new TenantPlanPurchaseApproveOrchestrator(
        tenantRepository, eventBus, platformSellerRepository, profileContactRepository,
    );
    const tenantPlanPurchaseApproveUseCase = new TenantPlanPurchaseApproveUseCase(tenantPlanPurchaseApproveOrchestrator, logger);

    const tenantPlanReceiptReadUseCase = new TenantPlanReceiptReadUseCase(new TenantPlanReceiptReadOrchestrator(planReceiptRepository), logger);
    const tenantPlanReceiptAdminListUseCase = new TenantPlanReceiptAdminListUseCase(
        new TenantPlanReceiptAdminListOrchestrator(planReceiptRepository), logger);
    const tenantPlanReceiptVoidUseCase = new TenantPlanReceiptVoidUseCase(new TenantPlanReceiptVoidOrchestrator(planReceiptRepository), logger);
    const tenantPlanReceiptReissueUseCase = new TenantPlanReceiptReissueUseCase(
        new TenantPlanReceiptReissueOrchestrator(planReceiptRepository, tenantRepository, platformSellerRepository, profileContactRepository),
        logger);

    const tenantPlanPurchaseRejectOrchestrator = new TenantPlanPurchaseRejectOrchestrator(tenantRepository, eventBus);
    const tenantPlanPurchaseRejectUseCase = new TenantPlanPurchaseRejectUseCase(tenantPlanPurchaseRejectOrchestrator, logger);

    const tenantPlanPurchaseReviewListOrchestrator = new TenantPlanPurchaseReviewListOrchestrator(tenantRepository, storageRepository, profileContactRepository);
    const tenantPlanPurchaseReviewListUseCase = new TenantPlanPurchaseReviewListUseCase(tenantPlanPurchaseReviewListOrchestrator, logger);

    const tenantPlanPurchaseLatestReadOrchestrator = new TenantPlanPurchaseLatestReadOrchestrator(tenantRepository);
    const tenantPlanPurchaseLatestReadUseCase = new TenantPlanPurchaseLatestReadUseCase(tenantPlanPurchaseLatestReadOrchestrator, logger);

    const tenantPlanPurchaseCancelOrchestrator = new TenantPlanPurchaseCancelOrchestrator(tenantRepository);
    const tenantPlanPurchaseCancelUseCase = new TenantPlanPurchaseCancelUseCase(tenantPlanPurchaseCancelOrchestrator, logger);

    const tenantPlanPurchaseHistoryListOrchestrator = new TenantPlanPurchaseHistoryListOrchestrator(tenantRepository);
    const tenantPlanPurchaseHistoryListUseCase = new TenantPlanPurchaseHistoryListUseCase(tenantPlanPurchaseHistoryListOrchestrator, logger);

    const tenantPlanPurchaseSlipReadOrchestrator = new TenantPlanPurchaseSlipReadOrchestrator(tenantRepository, storageRepository);
    const tenantPlanPurchaseSlipReadUseCase = new TenantPlanPurchaseSlipReadUseCase(tenantPlanPurchaseSlipReadOrchestrator, logger);

    const tenantPlanQuoteOrchestrator = new TenantPlanQuoteOrchestrator(tenantRepository, planQuotaFitChecker);
    const tenantPlanQuoteUseCase = new TenantPlanQuoteUseCase(tenantPlanQuoteOrchestrator, logger);

    const tenantPlanListOrchestrator = new TenantPlanListOrchestrator(tenantRepository);
    const tenantPlanListUseCase = new TenantPlanListUseCase(tenantPlanListOrchestrator, logger);

    const tenantSummaryReadOrchestrator = new TenantSummaryReadOrchestrator(tenantRepository);
    const tenantSummaryReadUseCase = new TenantSummaryReadUseCase(tenantSummaryReadOrchestrator, logger);

    const menuListOrchestrator = new MenuListOrchestrator(
        tenantRepository,
        rolePermissionRepository,
        menuRepository,
        new MenuAccessService(),
    );
    const menuListUseCase = new MenuListUseCase(menuListOrchestrator, logger);

    return {
        tenantPlanUpdateUseCase,
        tenantPlanPurchaseUseCase,
        tenantPlanPurchaseApproveUseCase,
        tenantPlanReceiptReadUseCase,
        tenantPlanReceiptAdminListUseCase,
        tenantPlanReceiptVoidUseCase,
        tenantPlanReceiptReissueUseCase,
        tenantPlanPurchaseRejectUseCase,
        tenantPlanPurchaseReviewListUseCase,
        tenantPlanPurchaseLatestReadUseCase,
        tenantPlanPurchaseCancelUseCase,
        tenantPlanPurchaseHistoryListUseCase,
        tenantPlanPurchaseSlipReadUseCase,
        tenantPlanQuoteUseCase,
        tenantPlanListUseCase,
        tenantPlanPurchaseSlipAttachUseCase,
        tenantPlanPurchaseReadUseCase,
        tenantSupportContactReadUseCase,
        tenantSummaryReadUseCase,
        menuListUseCase,
        storageRepository,
    }
};
