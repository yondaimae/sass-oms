import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {IBillingConfigRepository} from "@/server/billing/domain/contracts/billingConfig.repository";
import {BillingPeriodCalculationService} from "@/server/billing/domain/services/billingPeriod.service";
import {
    BillingCyclePeriodPreviewCommand,
    IResponseBillingCyclePeriodPreview,
} from "@/server/billing/applications/dto/billingCycle.dto";

export class BillingCyclePeriodPreviewOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly billingPeriodCalculationService: BillingPeriodCalculationService,
    ) {
    }

    public async execute(command: BillingCyclePeriodPreviewCommand): Promise<IResponseBillingCyclePeriodPreview> {
        const workSpaceId = command.workSpaceId as string;
        // BR-60 — preview = สิ่งที่จะใช้จริง: เดือนที่มีรอบแล้วคือวันของรอบนั้น ไม่มีค่อยคำนวณแบบเดียวกับตอนสร้าง
        const existing = await this.billingCycleRepository.findByMonth(workSpaceId, command.cycleMonth, command.cycleYear);
        if (existing) {
            return {startDate: existing.startDate, endDate: existing.endDate};
        }

        const {cutOffDay} = await this.billingConfigRepository.findByWorkSpaceId(workSpaceId);
        const previousCycle = await this.billingCycleRepository.findPreviousCycle(workSpaceId, command.cycleMonth, command.cycleYear);

        return this.billingPeriodCalculationService.compute({
            cutOffDay,
            cycleMonth: command.cycleMonth,
            cycleYear: command.cycleYear,
            lastBillingCycleEndDate: previousCycle?.endDate ?? null,
        });
    }
}
