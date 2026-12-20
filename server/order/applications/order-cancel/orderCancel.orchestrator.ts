import {IOrderRepository} from "@/server/order/domain/repositories/order.repository";
import {OrderTargetCommand} from "@/server/order/applications/dto/order.dto";
import {OrderNotEditableError, OrderNotFoundError} from "@/server/order/domain/errors/order.error";

// B4 — ยกเลิก (กติกา 9): PENDING → CANCELLED · ไม่ลบแถว · ยกเลิกแล้วแก้ไม่ได้ · สิทธิ์ change_order (ที่ action)
export type OrderCancelCommand = OrderTargetCommand;

export class OrderCancelOrchestrator {
    constructor(private readonly orderRepository: IOrderRepository, private readonly now: () => Date = () => new Date()) {
    }

    async execute(command: OrderCancelCommand): Promise<void> {
        const existing = await this.orderRepository.findById(command.id, command.workSpaceId);
        if (!existing) throw new OrderNotFoundError();
        if (!existing.isPending) throw new OrderNotEditableError();
        if (!await this.orderRepository.cancelPending(command.id, command.workSpaceId, this.now())) throw new OrderNotEditableError();
    }
}
