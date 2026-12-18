import {SpecialChargeEntity} from "@/server/billing/domain/entities/specialCharge.entity";
import {
    IResponseListSpecialCharge,
    RequestListSpecialChargeCommand
} from "@/server/billing/applications/dto/specialCharge.dto";

export interface ISpecialChargeRepository {
    create(data: SpecialChargeEntity): Promise<SpecialChargeEntity | null>;

    findById(id: string, workSpaceId: string): Promise<SpecialChargeEntity | null>;

    // roomIds = ห้องที่ live ของ workspace (จาก RoomPublicService) — รายการของห้องที่ถูกลบไม่ถูกคืน (phase 5b)
    list(request: RequestListSpecialChargeCommand, roomIds: string[]): Promise<IResponseListSpecialCharge>;

    update(command: SpecialChargeEntity): Promise<SpecialChargeEntity | null>;

    softDelete(id: string, workSpaceId: string): Promise<SpecialChargeEntity | null>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (revise op) — deactivate แถวเดิม + สร้างแถวใหม่ผูก referenceId
    // เหมือน update() แต่ไม่เปิด $transaction เอง (รับ tx จาก UoW ของ caller) ดู
    // docs/feature/billing/edit-invoice-special-charge.md ข้อ P1.2
    reviseCorrection(command: {
        previousSourceId: string;
        description: string;
        amount: number;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (create op) — สร้าง special charge ใหม่ตรงบน invoice ที่ generate ไปแล้ว
    createForInvoice(command: {
        roomId: string;
        description: string;
        amount: number;
        occurredAt: Date;
        actorId: string;
        workSpaceId: string;
    }): Promise<{ sourceId: string; amount: number }>;

    // ใช้เฉพาะผ่าน InvoiceItemReviseOrchestrator (delete op) — intent ไม่ส่งมา/'waive' = terminal (reason:
    // REASON_WAIVED), 'defer' = รอ generator หยิบไปสร้างต่อในงวดถัดไป (reason: REASON_DEFERRED) ดู
    // docs/feature/billing/edit-invoice-special-charge.md ข้อ P2.1
    deactivateSource(sourceId: string, workSpaceId: string, intent?: 'waive' | 'defer'): Promise<void>;
}
