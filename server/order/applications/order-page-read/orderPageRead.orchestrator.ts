import {IOrderRepository} from "@/server/order/domain/repositories/order.repository";
import {ICatalogOrderOptionsRepository} from "@/server/order/domain/contracts/catalogOrderOptions.repository";
import {IResponseOrder, IResponseOrderPage, OrderPageCommand} from "@/server/order/applications/dto/order.dto";
import {OrderEntity} from "@/server/order/domain/entities/order.entity";
import {todayInShopTimeZone} from "@/server/order/domain/services/orderDate.service";

// B4 — หน้า / (กรอกออเดอร์): รายการค้าง (หรือยกเลิกแล้ว) + ตัวเลือกของฟอร์มจาก catalog + วันนี้ตามเวลาไทย
// อ่าน 2 ทาง ต่อหน้า (ไม่ใช่ต่อออเดอร์) · ไม่มี cache (ข้อมูลออเดอร์เปลี่ยนตลอด)
export const toOrderResponse = (entity: OrderEntity): IResponseOrder => ({
    id: entity.id as string,
    customerName: entity.customerName,
    channel: entity.channel,
    orderedOn: entity.orderedOn,
    dueOn: entity.dueOn,
    itemsAmount: entity.itemsAmount,
    shippingAmount: entity.shippingAmount,
    totalAmount: entity.totalAmount,
    status: entity.status,
    note: entity.note,
    cancelledAt: entity.cancelledAt ? entity.cancelledAt.toISOString() : null,
    items: entity.items.map(({productId, productAttributeId, productName, attributeName, ballCount, presetId}) =>
        ({productId, productAttributeId, productName, attributeName, ballCount, presetId})),
    packs: entity.packs.map(({packTypeId, packTypeName, packBallCount, quantity}) => ({packTypeId, packTypeName, packBallCount, quantity})),
    totalBalls: entity.totalBalls,
    packCapacity: entity.packCapacity,
});

export class OrderPageReadOrchestrator {
    constructor(
        private readonly orderRepository: IOrderRepository,
        private readonly catalog: ICatalogOrderOptionsRepository,
        private readonly now: () => Date = () => new Date(),
    ) {
    }

    async execute(command: OrderPageCommand): Promise<IResponseOrderPage> {
        const [orders, options] = await Promise.all([
            this.orderRepository.list(command.workSpaceId, command.status),
            this.catalog.listOrderOptions(command.workSpaceId),
        ]);
        return {orders: orders.map(toOrderResponse), options, today: todayInShopTimeZone(this.now())};
    }
}
