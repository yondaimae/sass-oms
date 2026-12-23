import {OrderEntity, OrderItemProps, OrderPackProps, OrderPresetProps, OrderProps} from "@/server/order/domain/entities/order.entity";

export type OrderItemInput = Omit<OrderItemProps, 'id'>;
export type OrderPackInput = Omit<OrderPackProps, 'id'>;
export type OrderPresetInput = Omit<OrderPresetProps, 'id'>;
export type OrderListStatus = 'PENDING' | 'CANCELLED' | 'DONE';

// เนื้อออเดอร์ที่แก้ได้ (แทนแถวขนม/แพ็ก/สูตรทั้งชุด)
export type OrderContent = Pick<OrderProps, 'customerName' | 'channel' | 'orderedOn' | 'dueOn' | 'itemsAmount' | 'shippingAmount' | 'note'> & {
    items: OrderItemInput[];
    packs: OrderPackInput[];
    presets: OrderPresetInput[];
};

// B4 — ออเดอร์ของร้าน — ทุก method scope ด้วย workSpaceId · repository เปิดธุรกรรมเอง (แทนแถวทั้งชุด)
export interface IOrderRepository {
    // PENDING เรียงวันส่งใกล้สุดก่อน · CANCELLED เรียงยกเลิกล่าสุดก่อน · DONE (B6b) เรียงเสร็จล่าสุดก่อน เอา 50 ใบล่าสุด
    list(workSpaceId: string, status: OrderListStatus): Promise<OrderEntity[]>;

    findById(id: string, workSpaceId: string): Promise<OrderEntity | null>;

    // ออเดอร์ + แถวขนม + แพ็ก ในคำสั่งเดียว (atomic)
    create(entity: OrderEntity): Promise<OrderEntity>;

    // แก้เฉพาะออเดอร์ค้างของร้านนี้: แทนแถวขนม/แพ็กทั้งชุดในธุรกรรมเดียว · null = ไม่พบ/ไม่ค้างแล้ว (ไม่แตะแถวใดเลย)
    replacePending(id: string, workSpaceId: string, data: OrderContent): Promise<OrderEntity | null>;

    // PENDING → CANCELLED (ไม่ลบแถว) · false = ไม่พบ/ไม่ค้างแล้ว
    cancelPending(id: string, workSpaceId: string, cancelledAt: Date): Promise<boolean>;

    // B6 — PENDING → DONE + doneAt (updateMany ที่ where {id, workSpaceId, status:'PENDING'} แบบ cancelPending) · false = ไม่พบ/ไม่ค้างแล้ว
    markDonePending(id: string, workSpaceId: string, doneAt: Date): Promise<boolean>;

    // B6b — DONE → PENDING + ล้าง doneAt (updateMany where {id, workSpaceId, status:'DONE'}) · false = ไม่พบ/ไม่ใช่ DONE
    reopenDone(id: string, workSpaceId: string): Promise<boolean>;

    // ลบถาวรเฉพาะที่ยกเลิกแล้ว — แถวขนม/แพ็กหายตาม (Cascade) · false = ไม่พบ/ไม่ใช่ CANCELLED
    deleteCancelled(id: string, workSpaceId: string): Promise<boolean>;
}
