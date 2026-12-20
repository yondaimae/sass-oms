import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {PaymentMethodPrismaRepository} from "@/server/billing/infrastructure/prisma/paymentMethod.prisma.repository";
import {workSpacePublicService} from "@/server/tenant/di/workSpacePublic.container";
import {productPublicService} from "@/server/catalog/di/productPublic.container";
import {packTypePublicService} from "@/server/catalog/di/packTypePublic.container";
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
    productPublicService(), // B2 — hasProduct อ่านสดผ่าน Public Service ของ catalog
    packTypePublicService(), // B3 — hasPackType อ่านสดผ่าน Public Service ของ catalog
);

export const onboardingChecklistContainer = () => {
    const logger = new WinstonLogger();
    const onboardingChecklistReadUseCase = new OnboardingChecklistReadUseCase(createOnboardingChecklistReader(), logger);

    return {onboardingChecklistReadUseCase};
};
