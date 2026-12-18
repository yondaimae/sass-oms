import {IPlanReceiptRepository, PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {PlanReceiptAlreadyVoidError, PlanReceiptNotFoundError} from "@/server/tenant/domain/errors/tenant.error";

export interface TenantPlanReceiptVoidCommand {
    receiptId: string;
    actorId: string; // platform admin จาก session
    reason: string;
}

// D4 — ยกเลิกใบเสร็จ (เก็บไว้ ไม่ลบ) ไม่แตะแผน/วันหมดอายุของลูกค้า docs/feature/tenant/plan-purchase-receipt.md
export class TenantPlanReceiptVoidOrchestrator {
    constructor(private readonly planReceiptRepository: IPlanReceiptRepository) {
    }

    async execute(command: TenantPlanReceiptVoidCommand): Promise<PlanReceipt> {
        const result = await this.planReceiptRepository.voidReceipt(command.receiptId, command.actorId, command.reason.trim());
        if (result === 'ALREADY_VOID') {
            throw new PlanReceiptAlreadyVoidError();
        }
        if (!result) {
            throw new PlanReceiptNotFoundError();
        }
        return result;
    }
}
