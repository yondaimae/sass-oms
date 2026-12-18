import {RoomSubscriptionEntity} from "@/server/billing/domain/entities/roomSubscription.entity";
import {
    IResponseListRoomSubscription,
    RequestListRoomSubscriptionCommand
} from "@/server/billing/applications/dto/roomSubscription.dto";

export interface IRoomSubscriptionRepository {
    create(data: RoomSubscriptionEntity): Promise<RoomSubscriptionEntity | null>;

    // ใช้โดย group-create — สร้างหลายแถวพร้อมกันแบบ atomic ($transaction เดียว) แทนการวนลูปเรียก create() ทีละแถว
    // คืน null ถ้ามีห้องใดห้องหนึ่งใน data ไม่มีอยู่จริง (ไม่สร้างบางส่วน) ดู
    // docs/feature/billing/room-subscription-group-by-name.md
    createMany(data: RoomSubscriptionEntity[]): Promise<RoomSubscriptionEntity[] | null>;

    findById(id: string, workSpaceId: string): Promise<RoomSubscriptionEntity | null>;

    findByName(name: string, roomId: string, workSpaceId: string, excludeId?: string): Promise<RoomSubscriptionEntity | null>;

    // ใช้โดย group-create/group-update — คืนแถวปัจจุบันของชื่อนี้ทุกห้อง (ไม่รวมแถวที่ถูกลบ/ถูกแทนที่แล้ว) ดู
    // docs/feature/billing/room-subscription-group-by-name.md
    findByNameAcrossRooms(name: string, workSpaceId: string): Promise<RoomSubscriptionEntity[]>;

    // roomIds = ห้องที่ live ของ workspace (จาก RoomPublicService) — รายการของห้องที่ถูกลบไม่ถูกคืน (phase 5b)
    list(request: RequestListRoomSubscriptionCommand, roomIds: string[]): Promise<IResponseListRoomSubscription>;

    update(command: RoomSubscriptionEntity): Promise<RoomSubscriptionEntity | null>;

    softDelete(id: string, workSpaceId: string): Promise<RoomSubscriptionEntity | null>;

    // คืน roomIds (subset ของ input) ที่มีแถว active (ไม่ถูกแทนที่แล้ว) ชื่อนี้อยู่แล้ว — แทนการวนเรียก
    // findByName() ทีละห้อง ใช้ทั้งใน group-create และ group-update (rename-collision check) ดู
    // docs/fix/billing/room-subscription-group-batch-writes.md
    findExistingNamesAcrossRooms(name: string, roomIds: string[], workSpaceId: string): Promise<string[]>;

    // แถวปัจจุบัน (active, ไม่ถูกแทนที่/ลบ) ของห้องที่ live เรียง createdAt desc — ใช้สร้างตัวเลือกกลุ่มใน modal แก้ไขบิล
    // ดู docs/fix/billing/edit-invoice-subscription-mechanic.md
    findCurrentActive(workSpaceId: string, roomIds: string[]): Promise<RoomSubscriptionEntity[]>;

    // soft-delete หลายแถวพร้อมกันเป็น updateMany เดียว คืนจำนวนแถวที่ลบจริง (ผู้เรียกเทียบกับ ids.length
    // เพื่อจับ race ที่แถวถูกลบไปแล้วระหว่างทาง — เทียบเท่า guard `if (!deleted) throw` เดิมแต่ที่ระดับ batch)
    softDeleteMany(ids: string[], workSpaceId: string): Promise<number>;

    // chain-replace หลายแถวพร้อมกัน (deactivate เดิม + create ใหม่) ใน $transaction เดียว ใช้แทนการวนเรียก
    // update() ทีละแถวสำหรับ toKeep ที่ค่าจริงเปลี่ยน — คืน null ถ้ามีแถวใดถูกแทนที่ไปแล้ว (supersededBy)
    // ก่อนหน้านี้ (ทั้ง batch fail ไม่ทำบางส่วน เทียบเท่า guard เดิมใน update())
    replaceMany(changes: {
        itemId: string;
        roomId: string;
        name: string;
        amount: number;
        isActive: boolean;
    }[], workSpaceId: string): Promise<RoomSubscriptionEntity[] | null>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'update') — ไม่เปิด $transaction เอง, รับ tx จาก UoW ของ caller
    // แก้ได้แค่ราคา — แถวใหม่ใช้ชื่อเดิมของแถวต้นทางเสมอ (ชื่อเป็น key ของกลุ่ม)
    reviseCorrection(command: {
        previousSourceId: string;
        amount: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'create') — สร้าง RoomSubscription จริง (recurring
    // ต่อจากนี้ไปไม่ scope แค่ 1 เดือน ต่างจาก Adjustment/SpecialCharge) ดู
    // docs/feature/billing/edit-invoice-room-subscription.md ข้อ 3.2
    createForInvoice(command: {
        roomId: string;
        name: string;
        amount: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'delete') — intent ตาม
    // docs/feature/billing/edit-invoice-room-subscription.md ข้อ 3.3: ไม่ส่งมา/'removeFromBill' = ลบแค่บิลนี้
    // บิลเดียว (ไม่แตะ source เลย เดือนหน้ายังเก็บต่อ), 'cancelSubscription' = ปิด source ถาวร (เดือนหน้าไม่เก็บอีก)
    deactivateSource(sourceId: string, workSpaceId: string, intent?: 'removeFromBill' | 'cancelSubscription'): Promise<void>;
}
