import {ISpecialChargeRepository} from "@/server/billing/domain/repositories/specialCharge.repository";
import {
    CreateContext,
    IInvoiceItemReviseStrategy,
    InvoiceItemCreateResult,
    InvoiceItemReviseResult,
    ReviseContext,
} from "./invoiceItemRevise.strategy";
import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";
import {SpecialChargeReviseInputSchema} from "@/server/billing/applications/dto/invoiceItemRevise.dto";
import {specialChargeDateOfCycle} from "@/server/billing/domain/services/specialChargeDate.policy";

export class SpecialChargeInvoiceReviseStrategy implements IInvoiceItemReviseStrategy {
    constructor(private readonly specialChargeRepository: ISpecialChargeRepository) {
    }

    public async revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult> {
        if (!item.sourceId) {
            throw new Error('InvoiceItem is missing sourceId required for special charge revise');
        }
        const parsed = SpecialChargeReviseInputSchema.parse(input);

        const result = await this.specialChargeRepository.reviseCorrection({
            previousSourceId: item.sourceId,
            description: parsed.description,
            amount: parsed.amount,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        return {mode: 'computed', amount: result.amount, sourceId: result.sourceId};
    }

    public async create(roomId: string, input: unknown, ctx: CreateContext): Promise<InvoiceItemCreateResult> {
        const parsed = SpecialChargeReviseInputSchema.parse(input);
        const [cycleYear, cycleMonth] = ctx.cycleMonth.split('-').map(Number);

        const result = await this.specialChargeRepository.createForInvoice({
            roomId,
            description: parsed.description,
            amount: parsed.amount,
            occurredAt: specialChargeDateOfCycle(cycleMonth, cycleYear),
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        return {name: parsed.description, amount: result.amount, sourceId: result.sourceId};
    }

    // intent ไม่ส่งมา = waive (terminal) ดู docs/feature/billing/edit-invoice-special-charge.md ข้อ P2.1
    public async deactivateSource(sourceId: string, ctx: ReviseContext, intent?: 'waive' | 'defer'): Promise<void> {
        await this.specialChargeRepository.deactivateSource(sourceId, ctx.workSpaceId, intent);
    }
}
