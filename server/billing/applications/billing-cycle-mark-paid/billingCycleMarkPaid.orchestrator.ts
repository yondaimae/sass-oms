import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {BillingCycleEntity} from "@/server/billing/domain/entities/billingCycle.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {
    BillingCycleCannotUpdateStatusError,
    BillingCycleHasDraftError,
    BillingCycleNotFoundError,
    BillingCycleNotPublishedError,
} from "@/server/billing/domain/errors/billing.error";

export class BillingCycleMarkPaidOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string, actorId: string): Promise<BillingCycleEntity> {
        const existing = await this.billingCycleRepository.detail(command, workSpaceId);
        if (!existing) {
            throw new BillingCycleNotFoundError();
        }
        if (existing.status !== 'PUBLISHED') {
            throw new BillingCycleNotPublishedError();
        }
        // บิลร่างต้องผ่านการเผยแพร่ (guard บิลเก่า) ก่อน — ไม่ข้ามไปเป็น "ชำระแล้ว" ดู docs/fix/billing/rate-change-flow.md Rule F
        if (existing.invoices?.some((invoice) => invoice.status === 'DRAFT')) {
            throw new BillingCycleHasDraftError();
        }

        const result = await this.billingCycleRepository.markAllWithStatus(command, 'PAID', workSpaceId, actorId);
        if (!result) {
            throw new BillingCycleCannotUpdateStatusError();
        }
        return result;
    }
}
