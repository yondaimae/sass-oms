import {IPaymentMethodRepository} from "@/server/billing/domain/repositories/paymentMethod.repository";
import {ICommonExpenseRepository} from "@/server/billing/domain/repositories/commonExpense.repository";
import {IUtilitySettingRepository} from "@/server/billing/domain/repositories/utilitySetting.repository";
import {IBillingConfigRepository} from "@/server/billing/domain/repositories/billingConfig.repository";
import {IRoomRepository} from "@/server/billing/domain/contracts/room.repository";
import {IWorkSpaceRepository} from "@/server/billing/domain/contracts/workSpace.repository";
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto";
import {ICommonExpenseSettingRepository} from "@/server/billing/domain/repositories/commonExpenseSetting.repository";
import {IPaymentSetupSettingRepository} from "@/server/billing/domain/repositories/paymentSetupSetting.repository";

// อ่านสดเสมอ ไม่มี cache — ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
export class OnboardingChecklistReadOrchestrator {
    constructor(
        private readonly paymentMethodRepository: IPaymentMethodRepository,
        private readonly commonExpenseRepository: ICommonExpenseRepository,
        private readonly utilitySettingRepository: IUtilitySettingRepository,
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly roomRepository: IRoomRepository,
        private readonly workSpaceRepository: IWorkSpaceRepository,
        private readonly commonExpenseSettingRepository: ICommonExpenseSettingRepository,
        private readonly paymentSetupSettingRepository: IPaymentSetupSettingRepository,
    ) {
    }

    async execute(workSpaceId: string): Promise<IResponseOnboardingChecklistStatus> {
        const [
            everPaymentMethodCount, activePaymentMethodCount, paymentSetupSkipped,
            hasCommonExpenseRow, hasUtilitySetting, hasBillingConfig, hasRoom, hasWorkSpaceProfile, commonExpenseNotCollected,
        ] = await Promise.all([
            this.paymentMethodRepository.countEverByWorkSpaceId(workSpaceId),
            this.paymentMethodRepository.countActiveByWorkSpaceId(workSpaceId),
            this.paymentSetupSettingRepository.isSkipped(workSpaceId),
            this.commonExpenseRepository.existsByWorkSpaceId(workSpaceId),
            this.utilitySettingRepository.existsByWorkSpaceId(workSpaceId),
            this.billingConfigRepository.findWorkSpaceExist(workSpaceId),
            this.roomRepository.existsByWorkSpaceId(workSpaceId),
            this.workSpaceRepository.hasCompletedProfile(workSpaceId),
            this.commonExpenseSettingRepository.isNotCollected(workSpaceId),
        ]);

        return {
            hasWorkSpaceProfile,
            // K9-1 — ขั้น 2 เสร็จเมื่อเคยใส่ช่องทาง (ลบทีหลังไม่ล็อกกลับ) หรือกด "ข้ามไปก่อน"
            hasPaymentMethod: everPaymentMethodCount > 0 || paymentSetupSkipped,
            // APP-04a — ขั้น 3 เสร็จเมื่อมีรายการ หรือเลือก "หอนี้ไม่เก็บค่าส่วนกลาง" (ไม่ต้องสร้างรายการ 0 บาท)
            hasCommonExpense: hasCommonExpenseRow || commonExpenseNotCollected,
            hasUtilitySetting,
            hasBillingConfig,
            hasRoom,
            paymentSetupSkipped,
            hasActivePaymentMethod: activePaymentMethodCount > 0,
        };
    }
}
