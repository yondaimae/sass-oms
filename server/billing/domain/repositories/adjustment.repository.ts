import {AdjustmentEntity, AdjustmentType} from "@/server/billing/domain/entities/adjustment.entity";
import {
    IResponseListAdjustment,
    RequestListAdjustmentCommand
} from "@/server/billing/applications/dto/adjustment.dto";

export interface IAdjustmentRepository {
    create(data: AdjustmentEntity): Promise<AdjustmentEntity | null>;

    findById(id: string, workSpaceId: string): Promise<AdjustmentEntity | null>;

    findOverlapping(name: string, roomId: string, workSpaceId: string, startMonth: string, endMonth: string, excludeId?: string): Promise<AdjustmentEntity | null>;

    // roomIds = ห้องที่ live ของ workspace (จาก RoomPublicService) — รายการของห้องที่ถูกลบไม่ถูกคืน (phase 5b)
    list(request: RequestListAdjustmentCommand, roomIds: string[]): Promise<IResponseListAdjustment>;

    update(command: AdjustmentEntity): Promise<AdjustmentEntity | null>;

    softDelete(id: string, workSpaceId: string): Promise<AdjustmentEntity | null>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'update') — ไม่เปิด $transaction เอง, รับ tx จาก UoW ของ caller
    reviseCorrection(command: {
        previousSourceId: string;
        name: string;
        amount: number;
        type: AdjustmentType;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'create') — สร้างแถวที่ scope แค่ 1 เดือนของ invoice ที่กำลังแก้
    createForInvoice(command: {
        roomId: string;
        name: string;
        amount: number;
        type: AdjustmentType;
        cycleMonth: string;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (op: 'delete') — ปิด source กันโผล่ซ้ำถ้า regenerate ในอนาคต
    deactivateSource(sourceId: string, workSpaceId: string): Promise<void>;
}
