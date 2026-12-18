import {IAdjustmentRepository} from "@/server/billing/domain/repositories/adjustment.repository";
import {
    CreateContext,
    IInvoiceItemReviseStrategy,
    InvoiceItemCreateResult,
    InvoiceItemReviseResult,
    ReviseContext,
} from "./invoiceItemRevise.strategy";
import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";
import {AdjustmentReviseInputSchema} from "@/server/billing/applications/dto/invoiceItemRevise.dto";

export class AdjustmentInvoiceReviseStrategy implements IInvoiceItemReviseStrategy {
    constructor(private readonly adjustmentRepository: IAdjustmentRepository) {
    }

    public async revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult> {
        if (!item.sourceId) {
            throw new Error('InvoiceItem is missing sourceId required for adjustment revise');
        }
        const parsed = AdjustmentReviseInputSchema.parse(input);

        const result = await this.adjustmentRepository.reviseCorrection({
            previousSourceId: item.sourceId,
            name: parsed.name,
            amount: parsed.type === 'DISCOUNT' ? -parsed.amount : parsed.amount,
            type: parsed.type,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        return {mode: 'computed', amount: result.amount, sourceId: result.sourceId};
    }

    public async create(roomId: string, input: unknown, ctx: CreateContext): Promise<InvoiceItemCreateResult> {
        const parsed = AdjustmentReviseInputSchema.parse(input);

        const result = await this.adjustmentRepository.createForInvoice({
            roomId,
            name: parsed.name,
            amount: parsed.type === 'DISCOUNT' ? -parsed.amount : parsed.amount,
            type: parsed.type,
            cycleMonth: ctx.cycleMonth,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        return {name: parsed.name, amount: result.amount, sourceId: result.sourceId};
    }

    public async deactivateSource(sourceId: string, ctx: ReviseContext): Promise<void> {
        await this.adjustmentRepository.deactivateSource(sourceId, ctx.workSpaceId);
    }
}
