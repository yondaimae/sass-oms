import {IInvoiceRepository} from "@/server/billing/domain/repositories/invoice.repository";

export type InvoiceDraftExistsCommand = string;

// หน้าตั้งค่าเตือนหลังบันทึกว่าบิลร่างยังใช้ค่าเดิม ดู docs/fix/billing/draft-bill-delete-and-recreate.md Rule I
export class InvoiceDraftExistsOrchestrator {
    constructor(private readonly repository: IInvoiceRepository) {
    }

    async execute(workSpaceId: InvoiceDraftExistsCommand): Promise<boolean> {
        return (await this.repository.countDraft(workSpaceId)) > 0;
    }
}
