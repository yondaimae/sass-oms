import {IOrderRepository} from "@/server/order/domain/repositories/order.repository";
import {OrderTargetCommand} from "@/server/order/applications/dto/order.dto";
import {OrderNotDeletableError, OrderNotFoundError} from "@/server/order/domain/errors/order.error";

// B4 — ลบถาวร (กติกา 9b — เจ้าของสั่ง 20 ธ.ค. 2569): เฉพาะออเดอร์ที่ยกเลิกแล้ว · ออเดอร์ + แถวขนม + แพ็ก หายในคำสั่งเดียว
// สิทธิ์ delete_order (ที่ action) · ใช้ทั้งร้านจริง (กรอกซ้ำ) และล้างข้อมูลเทสต์
export type OrderDeleteCommand = OrderTargetCommand;

export class OrderDeleteOrchestrator {
    constructor(private readonly orderRepository: IOrderRepository) {
    }

    async execute(command: OrderDeleteCommand): Promise<void> {
        const existing = await this.orderRepository.findById(command.id, command.workSpaceId);
        if (!existing) throw new OrderNotFoundError();
        if (existing.status !== 'CANCELLED') throw new OrderNotDeletableError();
        if (!await this.orderRepository.deleteCancelled(command.id, command.workSpaceId)) throw new OrderNotDeletableError();
    }
}
