import {PaymentMethodEntity} from "@/server/billing/domain/entities/paymentMethod.entity";
import {
    IResponseListPaymentMethod,
    RequestListPaymentMethodCommand
} from "@/server/billing/applications/dto/paymentMethod.dto";

export interface IPaymentMethodRepository {
    create(data: PaymentMethodEntity): Promise<PaymentMethodEntity | null>;

    findById(id: string, workSpaceId: string): Promise<PaymentMethodEntity | null>;

    list(request: RequestListPaymentMethodCommand): Promise<IResponseListPaymentMethod>;

    update(data: PaymentMethodEntity): Promise<PaymentMethodEntity | null>;

    softDelete(id: string, workSpaceId: string): Promise<PaymentMethodEntity | null>;

    // ไม่ลบ + ทั้งเปิด/ปิดใช้งาน — ใช้กับเพดาน 2 ช่องทางต่อหอ
    countByWorkSpaceId(workSpaceId: string): Promise<number>;

    // K9-1 — นับรวมแถวที่ลบแล้ว: "หอนี้เคยใส่ช่องทางชำระเงิน" = ขั้นตั้งค่าเสร็จ ลบทีหลังก็ไม่ล็อกกลับหน้าตั้งค่า
    countEverByWorkSpaceId(workSpaceId: string): Promise<number>;

    // K9-1 — เฉพาะที่เปิดใช้งานและไม่ลบ = ช่องทางที่ผู้เช่าเห็นบนใบแจ้งหนี้ ("มีข้อมูลรับเงิน")
    countActiveByWorkSpaceId(workSpaceId: string): Promise<number>;
}
