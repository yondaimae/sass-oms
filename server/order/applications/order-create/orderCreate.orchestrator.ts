import {IOrderRepository} from "@/server/order/domain/repositories/order.repository";
import {ICatalogOrderOptionsRepository} from "@/server/order/domain/contracts/catalogOrderOptions.repository";
import {OrderCreateCommand as OrderCreateDto} from "@/server/order/applications/dto/order.dto";
import {OrderEntity} from "@/server/order/domain/entities/order.entity";
import {composeOrderLines} from "@/server/order/applications/order-create/orderComposition";

// B4 — บันทึกออเดอร์ใหม่ (ค้าง) — แถว/แพ็กตรวจกับตัวเลือกสดของ catalog แล้วคัดลอกชื่อ ณ ตอนสั่งลงออเดอร์
export type OrderCreateCommand = OrderCreateDto;

export class OrderCreateOrchestrator {
    constructor(
        private readonly orderRepository: IOrderRepository,
        private readonly catalog: ICatalogOrderOptionsRepository,
    ) {
    }

    async execute(command: OrderCreateCommand): Promise<OrderEntity> {
        const {workSpaceId, items, packs, presets, ...fields} = command;
        const options = await this.catalog.listOrderOptions(workSpaceId);
        const lines = composeOrderLines(items, packs, options, undefined, presets);
        return this.orderRepository.create(OrderEntity.create({
            workSpaceId,
            customerName: fields.customerName,
            channel: fields.channel,
            orderedOn: fields.orderedOn,
            dueOn: fields.dueOn,
            itemsAmount: fields.itemsAmount,
            shippingAmount: fields.shippingAmount,
            note: fields.note,
            status: 'PENDING',
            items: lines.items,
            packs: lines.packs,
            presets: lines.presets,
        }));
    }
}
