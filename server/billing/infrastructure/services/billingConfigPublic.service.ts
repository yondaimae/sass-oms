import {IBillingConfigRepository} from "@/server/meter/domain/contracts/billingConfig.repository";
import {IUtilitySettingRepository} from "@/server/meter/domain/contracts/utilitySetting.repository";
import {IBillingCycleUpdateRepository} from "@/server/meter/domain/contracts/billingCycleUpdate.repository";
import {ISetupStatusRepository} from "@/server/meter/domain/contracts/setupStatus.repository";
import {
    OnboardingSetupCompleteReadUseCase
} from "@/server/billing/applications/onboarding-setup-complete-read/onboardingSetupCompleteRead.usecase";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {BillingConfigReadUseCase} from "@/server/billing/applications/billing-config/billingConfigRead.usecase";
import {
    UtilitySettingFindForCycleUseCase
} from "@/server/billing/applications/utility-setting-find-for-cycle/utilitySettingFindForCycle.usecase";
import {
    BillingCycleFindInvoicedRoomsUseCase
} from "@/server/billing/applications/billing-cycle-find-invoiced-rooms/billingCycleFindInvoicedRooms.usecase";

export class BillingConfigPublicService implements IBillingConfigRepository, IUtilitySettingRepository, IBillingCycleUpdateRepository,
    ISetupStatusRepository {
    constructor(
        private readonly billingConfigReadUseCase: BillingConfigReadUseCase,
        private readonly utilitySettingFindForCycleUseCase: UtilitySettingFindForCycleUseCase,
        private readonly billingCycleFindInvoicedRoomsUseCase: BillingCycleFindInvoicedRoomsUseCase,
        private readonly onboardingSetupCompleteReadUseCase: OnboardingSetupCompleteReadUseCase,
    ) {
    }

    findByWorkSpaceId(worksSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.billingConfigReadUseCase.handle(worksSpaceId, traceId, audit);
    }

    findForCycle(workSpaceId: string, type: 'ELECTRIC' | 'WATER', cycleMonth: number, cycleYear: number) {
        const {traceId, audit} = getAuditContext();
        return this.utilitySettingFindForCycleUseCase.handle({workSpaceId, type, cycleMonth, cycleYear}, traceId, audit);
    }

    findRoomIdsWithLiveInvoice(workSpaceId: string, cycleMonth: number, cycleYear: number) {
        const {traceId, audit} = getAuditContext();
        return this.billingCycleFindInvoicedRoomsUseCase.handle({workSpaceId, cycleMonth, cycleYear}, traceId, audit);
    }

    // meter — BR-40 จดมิเตอร์ได้เมื่อตั้งค่าครั้งแรกครบ
    isSetupComplete(workSpaceId: string) {
        const {traceId, audit} = getAuditContext();
        return this.onboardingSetupCompleteReadUseCase.handle(workSpaceId, traceId, audit);
    }
}
