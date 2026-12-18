import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {BillingCycleEntity} from "@/server/billing/domain/entities/billingCycle.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {BillingCycleNotDraftError, BillingCycleNotFoundError} from "@/server/billing/domain/errors/billing.error";
import {InvoiceStaleDraftCheck} from "@/server/billing/applications/invoice-stale-draft-check/invoiceStaleDraftCheck.service";

export class BillingCyclePublishOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
        private readonly staleDraftCheck: Pick<InvoiceStaleDraftCheck, 'assertFresh'>,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string, actorId: string): Promise<BillingCycleEntity> {
        const existing = await this.billingCycleRepository.detail(command, workSpaceId);
        if (!existing) {
            throw new BillingCycleNotFoundError();
        }
        if (existing.status !== 'DRAFT') {
            throw new BillingCycleNotDraftError();
        }
        // บิลร่างที่ใช้ข้อมูลเก่าไปถึงผู้เช่าไม่ได้ — docs/fix/billing/rate-change-flow.md Rule E
        await this.staleDraftCheck.assertFresh(workSpaceId, existing.cycleMonth, existing.cycleYear);

        const result = await this.billingCycleRepository.publish(command, workSpaceId, actorId);
        if (!result) {
            throw new Error('Failed to publish billing cycle');
        }
        return result;
    }
}
