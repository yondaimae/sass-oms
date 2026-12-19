import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {PaymentMethodPrismaRepository} from "@/server/billing/infrastructure/prisma/paymentMethod.prisma.repository";
import {PaymentSetupSettingPrismaRepository} from "@/server/billing/infrastructure/prisma/paymentSetupSetting.prisma.repository";
import {workSpacePublicService} from "@/server/tenant/di/workSpacePublic.container";
import {
    OnboardingChecklistReadOrchestrator
} from "@/server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.orchestrator";
import {
    OnboardingChecklistReadUseCase
} from "@/server/billing/applications/onboarding-checklist-read/onboardingChecklistRead.usecase";

// checklist สดเสมอ — ใช้ตัดสินหน้าตั้งค่าครั้งแรกของ dashboard ห้ามห่อ cache: prod มี 2 replica ที่ cache ไม่แชร์กัน
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
export const createOnboardingChecklistReader = () => new OnboardingChecklistReadOrchestrator(
    new PaymentMethodPrismaRepository(prisma),
    workSpacePublicService(),
    new PaymentSetupSettingPrismaRepository(prisma),
);

export const onboardingChecklistContainer = () => {
    const logger = new WinstonLogger();
    const onboardingChecklistReadUseCase = new OnboardingChecklistReadUseCase(createOnboardingChecklistReader(), logger);

    return {onboardingChecklistReadUseCase};
};
