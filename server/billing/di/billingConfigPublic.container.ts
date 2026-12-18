import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {BillingConfigPrismaRepository} from "@/server/billing/infrastructure/prisma/billingConfig.prisma.repository";
import {UtilitySettingPrismaRepository} from "@/server/billing/infrastructure/prisma/utilitySetting.prisma.repository";
import {BillingCyclePrismaRepository} from "@/server/billing/infrastructure/prisma/billingCycle.prisma.repository";
import {
    BillingConfigReadOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigRead.orchestrator";
import {BillingConfigReadUseCase} from "@/server/billing/applications/billing-config/billingConfigRead.usecase";
import {
    UtilitySettingFindForCycleOrchestrator
} from "@/server/billing/applications/utility-setting-find-for-cycle/utilitySettingFindForCycle.orchestrator";
import {
    UtilitySettingFindForCycleUseCase
} from "@/server/billing/applications/utility-setting-find-for-cycle/utilitySettingFindForCycle.usecase";
import {
    BillingCycleFindInvoicedRoomsOrchestrator
} from "@/server/billing/applications/billing-cycle-find-invoiced-rooms/billingCycleFindInvoicedRooms.orchestrator";
import {
    BillingCycleFindInvoicedRoomsUseCase
} from "@/server/billing/applications/billing-cycle-find-invoiced-rooms/billingCycleFindInvoicedRooms.usecase";
import {createOnboardingChecklistReader} from "@/server/billing/di/onboardingChecklist.container";
import {SetupCompleteGuard} from "@/server/billing/applications/setup-complete-guard/setupCompleteGuard.service";
import {
    OnboardingSetupCompleteReadOrchestrator
} from "@/server/billing/applications/onboarding-setup-complete-read/onboardingSetupCompleteRead.orchestrator";
import {
    OnboardingSetupCompleteReadUseCase
} from "@/server/billing/applications/onboarding-setup-complete-read/onboardingSetupCompleteRead.usecase";
import {BillingConfigPublicService} from "@/server/billing/infrastructure/services/billingConfigPublic.service";

export const billingConfigPublicService = () => {
    const logger = new WinstonLogger();
    const billingConfigRepository = new BillingConfigPrismaRepository(prisma);
    const utilitySettingRepository = new UtilitySettingPrismaRepository(prisma);
    const billingCycleRepository = new BillingCyclePrismaRepository(prisma);

    const billingConfigReadUseCase = new BillingConfigReadUseCase(
        // อ่านสดเสมอ — meter ใช้วันตัดรอบเป็น guard และ cache ไม่แชร์ระหว่าง 2 replica (docs/fix/cache/a2-uncache-guard-reads.md)
        new BillingConfigReadOrchestrator(billingConfigRepository),
        logger,
    );
    const utilitySettingFindForCycleUseCase = new UtilitySettingFindForCycleUseCase(
        new UtilitySettingFindForCycleOrchestrator(utilitySettingRepository),
        logger,
    );
    // meter ล็อกการจดมิเตอร์ต่อห้องตามบิลที่ยังอยู่ (สด ไม่ cache เพราะเป็น guard)
    const billingCycleFindInvoicedRoomsUseCase = new BillingCycleFindInvoicedRoomsUseCase(
        new BillingCycleFindInvoicedRoomsOrchestrator(billingCycleRepository),
        logger,
    );

    // BR-40 — meter ถามว่าตั้งค่าครั้งแรกครบหรือยัง (checklist สด ไม่ผ่าน cache เพราะเป็น guard)
    const onboardingSetupCompleteReadUseCase = new OnboardingSetupCompleteReadUseCase(
        new OnboardingSetupCompleteReadOrchestrator(new SetupCompleteGuard(createOnboardingChecklistReader())),
        logger,
    );

    return new BillingConfigPublicService(
        billingConfigReadUseCase, utilitySettingFindForCycleUseCase, billingCycleFindInvoicedRoomsUseCase, onboardingSetupCompleteReadUseCase,
    );
};
