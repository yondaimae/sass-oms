import {IBillingConfigRepository} from "@/server/billing/domain/repositories/billingConfig.repository";
import {WorkSpaceIdCommand} from "@/server/billing/applications/dto/billingConfig.dto";
import {InvoiceOrientationType} from "@/server/billing/domain/entities/billingConfig.entity";

// อ่านสดเสมอ ไม่มี cache — docs/fix/cache/onboarding-checklist-stale-across-replicas.md
export class BillingConfigReadOrchestrator {
    constructor(private readonly billingConfigRepo: Pick<IBillingConfigRepository, 'findByWorkSpaceId'>) {
    }

    async execute(workSpaceId: WorkSpaceIdCommand): Promise<{ cutOffDay: number; invoiceOrientation: InvoiceOrientationType }> {
        const res = await this.billingConfigRepo.findByWorkSpaceId(workSpaceId);
        if (!res) {
            throw new Error("Billing config does not exist");
        }
        return res
    }
}
