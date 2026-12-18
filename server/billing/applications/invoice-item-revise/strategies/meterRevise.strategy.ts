import {IMeterRecordReviseRepository} from "@/server/billing/domain/contracts/meterRecordRevise.repository";
import {
    CreateContext,
    IInvoiceItemReviseStrategy,
    InvoiceItemCreateResult,
    InvoiceItemReviseResult,
    ReviseContext,
} from "./invoiceItemRevise.strategy";
import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";
import {MeterCreateInputSchema, MeterReviseInputSchema} from "@/server/billing/applications/dto/invoiceItemRevise.dto";

const METER_ITEM_NAME: Record<'ELECTRIC' | 'WATER', string> = {
    ELECTRIC: 'ค่าไฟฟ้า',
    WATER: 'ค่าน้ำประปา',
};

export class MeterInvoiceReviseStrategy implements IInvoiceItemReviseStrategy {
    constructor(private readonly meterRecordReviseRepository: IMeterRecordReviseRepository) {
    }

    public async revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult> {
        if (!item.sourceId) {
            throw new Error('InvoiceItem is missing sourceId required for meter revise');
        }
        const meterInput = MeterReviseInputSchema.parse(input);

        const result = await this.meterRecordReviseRepository.reviseCorrection({
            previousSourceId: item.sourceId,
            newPrevReading: meterInput.newPrevReading,
            newCurrReading: meterInput.newCurrReading,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        // amount/sourceId come from the newly created MeterReading — orchestrator's
        // reviseItem() handles the atomic InvoiceItem/Invoice/BillingCycle recalc.
        return {
            mode: 'computed',
            amount: result.amount,
            sourceId: result.sourceId,
        };
    }

    public async create(roomId: string, input: unknown, ctx: CreateContext): Promise<InvoiceItemCreateResult> {
        const parsed = MeterCreateInputSchema.parse(input);
        const [cycleYear, cycleMonth] = ctx.cycleMonth.split('-').map(Number);

        const result = await this.meterRecordReviseRepository.createForInvoice({
            roomId,
            type: parsed.type,
            prevReading: parsed.prevReading,
            currReading: parsed.currReading,
            cycleMonth,
            cycleYear,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        return {
            name: METER_ITEM_NAME[parsed.type],
            amount: result.amount,
            sourceId: result.sourceId,
        };
    }
}
