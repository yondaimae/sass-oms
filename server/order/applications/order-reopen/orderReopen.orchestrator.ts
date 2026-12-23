import {IOrderRepository} from "@/server/order/domain/repositories/order.repository";
import {OrderTargetCommand} from "@/server/order/applications/dto/order.dto";
import {OrderNotFoundError, OrderNotReopenableError} from "@/server/order/domain/errors/order.error";

// B6b — ย้อน "เสร็จแล้ว" → ค้าง: DONE → PENDING + ล้าง doneAt · ไม่แตะแถวขนม/สูตร/แพ็ก · ไม่พบ/ร้านอื่น = ไม่พบ · ไม่ใช่ DONE/แข่งกันเปลี่ยนสถานะ = error (ไม่เงียบ)
// สิทธิ์ change_packing (ที่ action) · docs/feature/bakery/B6b-done-orders.md
export type OrderReopenCommand = OrderTargetCommand;

export class OrderReopenOrchestrator {
    constructor(private readonly orderRepository: IOrderRepository) {
    }

    async execute(command: OrderReopenCommand): Promise<void> {
        const existing = await this.orderRepository.findById(command.id, command.workSpaceId);
        if (!existing) throw new OrderNotFoundError();
        if (!existing.isDone) throw new OrderNotReopenableError();
        if (!await this.orderRepository.reopenDone(command.id, command.workSpaceId)) throw new OrderNotReopenableError();
    }
}
