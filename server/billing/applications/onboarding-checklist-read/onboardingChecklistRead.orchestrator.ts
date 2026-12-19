import {IPaymentMethodRepository} from "@/server/billing/domain/repositories/paymentMethod.repository";
import {IWorkSpaceRepository} from "@/server/billing/domain/contracts/workSpace.repository";
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto";
import {IPaymentSetupSettingRepository} from "@/server/billing/domain/repositories/paymentSetupSetting.repository";

// อ่านสดเสมอ ไม่มี cache — ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
// S2a — ตัดขั้นของหอ (ค่าส่วนกลาง/ค่าน้ำไฟ/รอบบิล/ห้อง) ออก (docs/feature/bakery/S2a-remove-dorm-business-code.md)
export class OnboardingChecklistReadOrchestrator {
    constructor(
        private readonly paymentMethodRepository: IPaymentMethodRepository,
        private readonly workSpaceRepository: IWorkSpaceRepository,
        private readonly paymentSetupSettingRepository: IPaymentSetupSettingRepository,
    ) {
    }

    async execute(workSpaceId: string): Promise<IResponseOnboardingChecklistStatus> {
        const [everPaymentMethodCount, activePaymentMethodCount, paymentSetupSkipped, hasWorkSpaceProfile] = await Promise.all([
            this.paymentMethodRepository.countEverByWorkSpaceId(workSpaceId),
            this.paymentMethodRepository.countActiveByWorkSpaceId(workSpaceId),
            this.paymentSetupSettingRepository.isSkipped(workSpaceId),
            this.workSpaceRepository.hasCompletedProfile(workSpaceId),
        ]);

        return {
            hasWorkSpaceProfile,
            // K9-1 — เคยใส่ช่องทาง (ลบทีหลังไม่ล็อกกลับ) หรือกด "ข้ามไปก่อน" — ข้อมูลประกอบ ไม่บังคับ
            hasPaymentMethod: everPaymentMethodCount > 0 || paymentSetupSkipped,
            paymentSetupSkipped,
            hasActivePaymentMethod: activePaymentMethodCount > 0,
        };
    }
}
