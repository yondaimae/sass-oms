import {IOrderRepository} from "@/server/order/domain/repositories/order.repository";
import {IResponseOrder} from "@/server/order/applications/dto/order.dto";
import {toOrderResponse} from "@/server/order/applications/order-page-read/orderPageRead.orchestrator";
import {todayInShopTimeZone} from "@/server/order/domain/services/orderDate.service";

// B6 — แท็บ "แพ็ก": ออเดอร์ค้างของร้านเรียงวันส่งใกล้สุดก่อน (list(PENDING) ตัวเดียวกับหน้า / — ไม่มีข้อมูลแยก ไม่ cache) + วันนี้ตามเวลาไทย
// ให้ฝั่งแสดงตัดสิน "เลยกำหนด" ด้วย isOverdue(dueOn, today) · แยกสูตร/เดี่ยวด้วย groupOrderLines (ฝั่ง client) — ไม่มีกฎจัดกลุ่มที่สอง
export interface PackingListReadCommand {
    workSpaceId: string;
}

export interface IResponsePackingList {
    orders: IResponseOrder[];
    today: string;
}

export class PackingListReadOrchestrator {
    constructor(private readonly orderRepository: IOrderRepository, private readonly now: () => Date = () => new Date()) {
    }

    async execute(command: PackingListReadCommand): Promise<IResponsePackingList> {
        const orders = await this.orderRepository.list(command.workSpaceId, 'PENDING');
        return {orders: orders.map(toOrderResponse), today: todayInShopTimeZone(this.now())};
    }
}
