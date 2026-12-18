import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";
import {BillingCycleEntity} from "@/server/billing/domain/entities/billingCycle.entity";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {
    BillingCycleHasPublishedInvoiceError,
    BillingCycleNotDraftError,
    BillingCycleNotFoundError,
} from "@/server/billing/domain/errors/billing.error";

// ลบรอบบิลร่างทั้งรอบ — ค่าตั้งผิดทั้งหอ แก้ค่าตั้งแล้วสร้างรอบใหม่ (docs/fix/billing/draft-bill-delete-and-recreate.md)
export class BillingCycleDeleteOrchestrator {
    constructor(
        private readonly billingCycleRepository: IBillingCycleRepository,
    ) {
    }

    public async execute(command: DeleteIdCommand, workSpaceId: string, actorId: string): Promise<BillingCycleEntity> {
        const existing = await this.billingCycleRepository.detail(command, workSpaceId);
        if (!existing) throw new BillingCycleNotFoundError();
        if (existing.status !== 'DRAFT') throw new BillingCycleNotDraftError();
        // เผยแพร่ทีละห้องได้โดยรอบยังเป็น DRAFT — รอบที่มีบิลที่ผู้เช่าเห็นแล้วลบไม่ได้
        if (existing.invoices?.some((invoice) => invoice.status !== 'DRAFT')) {
            throw new BillingCycleHasPublishedInvoiceError();
        }

        // repository เช็คซ้ำใน transaction — null = มีบิลถูกเผยแพร่แทรกระหว่างเช็คกับลบ
        const result = await this.billingCycleRepository.softDelete(command, workSpaceId, actorId);
        if (!result) throw new BillingCycleHasPublishedInvoiceError();
        return result;
    }
}
