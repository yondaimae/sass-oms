import {IOrderRepository} from "@/server/order/domain/repositories/order.repository";
import {ICatalogOrderOptionsRepository} from "@/server/order/domain/contracts/catalogOrderOptions.repository";
import {OrderUpdateCommand as OrderUpdateDto} from "@/server/order/applications/dto/order.dto";
import {OrderEntity} from "@/server/order/domain/entities/order.entity";
import {OrderNotEditableError, OrderNotFoundError} from "@/server/order/domain/errors/order.error";
import {composeOrderLines} from "@/server/order/applications/order-create/orderComposition";

// B4 — แก้ออเดอร์ (กติกา 8): เฉพาะออเดอร์ค้าง · แทนแถวขนม/แพ็กทั้งชุดในธุรกรรมเดียว (repository)
// แถว/แพ็กที่อยู่ในออเดอร์เดิมคงไว้ได้แม้ถูกปิด/ลบใน catalog แล้ว · เพิ่มใหม่ได้เฉพาะที่เปิดอยู่
export type OrderUpdateCommand = OrderUpdateDto;

export class OrderUpdateOrchestrator {
    constructor(
        private readonly orderRepository: IOrderRepository,
        private readonly catalog: ICatalogOrderOptionsRepository,
    ) {
    }

    async execute(command: OrderUpdateCommand): Promise<OrderEntity> {
        const {id, workSpaceId, items, packs, presets, ...fields} = command;
        const existing = await this.orderRepository.findById(id, workSpaceId);
        if (!existing) throw new OrderNotFoundError();
        if (!existing.isPending) throw new OrderNotEditableError();

        const options = await this.catalog.listOrderOptions(workSpaceId);
        const lines = composeOrderLines(items, packs, options, {items: existing.items, packs: existing.packs, presets: existing.presets}, presets);
        const updated = await this.orderRepository.replacePending(id, workSpaceId, {
            customerName: fields.customerName,
            channel: fields.channel,
            orderedOn: fields.orderedOn,
            dueOn: fields.dueOn,
            itemsAmount: fields.itemsAmount,
            shippingAmount: fields.shippingAmount,
            note: fields.note,
            items: lines.items,
            packs: lines.packs,
            presets: lines.presets,
        });
        // ระหว่างแก้ถูกยกเลิก/ลบพร้อมกัน — repository ไม่แตะแถวใดเลย
        if (!updated) throw new OrderNotEditableError();
        return updated;
    }
}
