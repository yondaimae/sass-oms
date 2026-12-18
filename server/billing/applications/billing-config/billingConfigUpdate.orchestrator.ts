import {IBillingConfigRepository} from "@/server/billing/domain/repositories/billingConfig.repository";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {BillingConfigEntity} from "@/server/billing/domain/entities/billingConfig.entity";
import {BillingConfigCommand} from "@/server/billing/applications/dto/billingConfig.dto";
import {BillingConfigCutoffDayLockedError} from "@/server/billing/domain/errors/billingConfig.errors";
import {isBillingCycleLockBypassed} from "@/server/share/libs/devEnv";

export class BillingConfigUpdateOrchestrator {
    constructor(
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly billingCycleRepository: IBillingCycleRepository,
    ) {
    }

    public async execute(command: BillingConfigCommand): Promise<BillingConfigEntity> {
        const workSpaceId = command.workSpaceId as string;
        const existing = await this.billingConfigRepository.findByWorkSpaceId(workSpaceId);

        // Safety Lock: cutoffDay ล็อกทันทีที่พื้นที่นี้เคยออกรอบบิลไปแล้ว (มี BillingCycle อยู่จริง) เพราะเปลี่ยน
        // cutoffDay ตอนนี้จะทำให้ช่วงบิลของรอบที่ออกไปแล้วคลาดเคลื่อนย้อนหลัง — เช็คเฉพาะตอนค่าจะเปลี่ยนจริงเท่านั้น
        if (existing.cutOffDay !== command.cutoffDay && !isBillingCycleLockBypassed()) {
            const hasAnyBillingCycle = await this.billingCycleRepository.existsAnyBillingCycle(workSpaceId);
            if (hasAnyBillingCycle) {
                throw new BillingConfigCutoffDayLockedError();
            }
        }

        const entity = BillingConfigEntity.create(command);
        const result = await this.billingConfigRepository.update(entity);
        if (!result) {
            throw new Error('Failed to update billing config');
        }
        return result;
    }
}
