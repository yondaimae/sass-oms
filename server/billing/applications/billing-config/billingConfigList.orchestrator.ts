import {IBillingConfigRepository} from "@/server/billing/domain/repositories/billingConfig.repository";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {
    IResponseListBillingConfigWithLock,
    RequestListBillingConfigCommand
} from "@/server/billing/applications/dto/billingConfig.dto";
import {isBillingCycleLockBypassed} from "@/server/share/libs/devEnv";

export class BillingConfigListOrchestrator {
    constructor(
        private readonly billingConfigRepository: IBillingConfigRepository,
        private readonly billingCycleRepository: IBillingCycleRepository,
    ) {
    }

    public async execute(command: RequestListBillingConfigCommand): Promise<IResponseListBillingConfigWithLock> {
        const list = await this.billingConfigRepository.list(command);
        if (!list) {
            return {
                data: [],
                total: 0,
            };
        }

        const data = await Promise.all(list.data.map(async (item) => ({
            id: item.id,
            workSpaceId: item.workSpaceId,
            cutoffDay: item.cutoffDay,
            invoiceOrientation: item.invoiceOrientation ?? 'PORTRAIT',
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            isLocked: item.workSpaceId && !isBillingCycleLockBypassed()
                ? await this.billingCycleRepository.existsAnyBillingCycle(item.workSpaceId)
                : false,
        })));
        return {
            data,
            total: list.total,
        };
    }
}
