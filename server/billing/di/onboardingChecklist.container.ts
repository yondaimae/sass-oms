import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {PaymentMethodPrismaRepository} from "@/server/billing/infrastructure/prisma/paymentMethod.prisma.repository";
import {CommonExpensePrismaRepository} from "@/server/billing/infrastructure/prisma/commonExpense.prisma.repository";
import {UtilitySettingPrismaRepository} from "@/server/billing/infrastructure/prisma/utilitySetting.prisma.repository";
import {BillingConfigPrismaRepository} from "@/server/billing/infrastructure/prisma/billingConfig.prisma.repository";
import {CommonExpenseSettingPrismaRepository} from "@/server/billing/infrastructure/prisma/commonExpenseSetting.prisma.repository";
import {PaymentSetupSettingPrismaRepository} from "@/server/billing/infrastructure/prisma/paymentSetupSetting.prisma.repository";
import {roomPublicService} from "@/server/rooms/di/roomPublic.container";
import {workSpacePublicService} from "@/server/tenant/di/workSpacePublic.container";
import {
    OnboardingChecklistReadOrchestrator
} from "@/server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator";
import {
    OnboardingChecklistReadUseCase
} from "@/server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.usecase";

// checklist สดเสมอ — ใช้ทั้งเป็น guard (BR-40) และตัดสินหน้าตั้งค่าครั้งแรกของ dashboard ห้ามห่อ cache: prod มี 2 replica ที่ cache ไม่แชร์กัน
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
export const createOnboardingChecklistReader = () => {
    const paymentMethodRepository = new PaymentMethodPrismaRepository(prisma);
    const commonExpenseRepository = new CommonExpensePrismaRepository(prisma);
    const utilitySettingRepository = new UtilitySettingPrismaRepository(prisma);
    const billingConfigRepository = new BillingConfigPrismaRepository(prisma);
    const roomRepository = roomPublicService();
    const workSpaceRepository = workSpacePublicService();

    return new OnboardingChecklistReadOrchestrator(
        paymentMethodRepository,
        commonExpenseRepository,
        utilitySettingRepository,
        billingConfigRepository,
        roomRepository,
        workSpaceRepository,
        new CommonExpenseSettingPrismaRepository(prisma),
        new PaymentSetupSettingPrismaRepository(prisma),
    );
};

export const onboardingChecklistContainer = () => {
    const logger = new WinstonLogger();
    const onboardingChecklistReadOrchestrator = createOnboardingChecklistReader();
    const onboardingChecklistReadUseCase = new OnboardingChecklistReadUseCase(onboardingChecklistReadOrchestrator, logger);

    return {onboardingChecklistReadUseCase};
};
