import {IOrderRepository} from "@/server/order/domain/repositories/order.repository";
import {OrderTargetCommand} from "@/server/order/applications/dto/order.dto";
import {OrderNotCompletableError, OrderNotFoundError} from "@/server/order/domain/errors/order.error";

// B6 Rule E/G — "เสร็จแล้ว": PENDING → DONE + doneAt · ไม่ลบแถว · ไม่พบ/ร้านอื่น = ไม่พบ · ไม่ค้างแล้ว/แข่งกันเปลี่ยนสถานะ = error (ไม่เงียบ)
// สิทธิ์ change_packing (ที่ action) · docs/feature/bakery/B6-packing-tab.md
export type OrderDoneCommand = OrderTargetCommand;

export class OrderDoneOrchestrator {
    constructor(private readonly orderRepository: IOrderRepository, private readonly now: () => Date = () => new Date()) {
    }

    async execute(command: OrderDoneCommand): Promise<void> {
        const existing = await this.orderRepository.findById(command.id, command.workSpaceId);
        if (!existing) throw new OrderNotFoundError();
        if (!existing.isPending) throw new OrderNotCompletableError();
        if (!await this.orderRepository.markDonePending(command.id, command.workSpaceId, this.now())) throw new OrderNotCompletableError();
    }
}
