import {IRoomSubscriptionRepository} from "@/server/billing/domain/repositories/roomSubscription.repository";
import {
    CreateContext,
    IInvoiceItemReviseStrategy,
    InvoiceItemCreateResult,
    InvoiceItemReviseResult,
    ReviseContext,
} from "./invoiceItemRevise.strategy";
import {InvoiceItemProps} from "@/server/billing/domain/entities/invoiceItem.entity";
import {
    RoomSubscriptionCreateInputSchema,
    RoomSubscriptionReviseInputSchema
} from "@/server/billing/applications/dto/invoiceItemRevise.dto";
import {RoomSubscriptionNameExistError} from "@/server/billing/domain/errors/billing.error";

export class RoomSubscriptionInvoiceReviseStrategy implements IInvoiceItemReviseStrategy {
    constructor(private readonly roomSubscriptionRepository: IRoomSubscriptionRepository) {
    }

    public async revise(item: InvoiceItemProps, input: unknown, ctx: ReviseContext): Promise<InvoiceItemReviseResult> {
        if (!item.sourceId) {
            throw new Error('InvoiceItem is missing sourceId required for room subscription revise');
        }
        const parsed = RoomSubscriptionReviseInputSchema.parse(input);

        const result = await this.roomSubscriptionRepository.reviseCorrection({
            previousSourceId: item.sourceId,
            amount: parsed.amount,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        return {mode: 'computed', amount: result.amount, sourceId: result.sourceId};
    }

    // ต่างจาก Adjustment/SpecialCharge — ต้องสร้าง RoomSubscription แถวจริง (recurring ต่อจากนี้ไป ไม่ scope
    // แค่เดือนเดียว) ดู docs/feature/billing/edit-invoice-room-subscription.md ข้อ 3.2 — ctx.cycleMonth
    // ไม่ถูกใช้เลย (ไม่มี field วันที่ให้ scope)
    public async create(roomId: string, input: unknown, ctx: CreateContext): Promise<InvoiceItemCreateResult> {
        const parsed = RoomSubscriptionCreateInputSchema.parse(input);

        // 1 ห้องมีชื่อซ้ำไม่ได้ — กติกาเดียวกับหน้า Settings (group create/rename) อยู่ใน tx เดียวกับทั้ง batch จึงกัน
        // รายการใหม่ชื่อซ้ำกันเองใน request เดียวด้วย ดู docs/fix/billing/edit-invoice-subscription-mechanic.md
        const collisions = await this.roomSubscriptionRepository.findExistingNamesAcrossRooms(parsed.name, [roomId], ctx.workSpaceId);
        if (collisions.length > 0) {
            throw new RoomSubscriptionNameExistError();
        }

        const result = await this.roomSubscriptionRepository.createForInvoice({
            roomId,
            name: parsed.name,
            amount: parsed.amount,
            actorId: ctx.actorId,
            workSpaceId: ctx.workSpaceId,
        });

        return {name: parsed.name, amount: result.amount, sourceId: result.sourceId};
    }

    // intent ตาม docs/feature/billing/edit-invoice-room-subscription.md ข้อ 3.3 — ไม่ส่งมา/'removeFromBill'
    // = ลบแค่บิลนี้บิลเดียว (repository ไม่แตะ source เลย), 'cancelSubscription' = ปิด source ถาวร
    public async deactivateSource(sourceId: string, ctx: ReviseContext, intent?: 'removeFromBill' | 'cancelSubscription'): Promise<void> {
        await this.roomSubscriptionRepository.deactivateSource(sourceId, ctx.workSpaceId, intent);
    }
}
