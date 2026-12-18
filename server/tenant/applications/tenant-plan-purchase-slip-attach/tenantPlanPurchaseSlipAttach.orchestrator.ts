import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {IEventBus} from "@/server/share/events/domain/eventBus.interface";
import {IStorageRepository} from "@/server/tenant/domain/contracts/storage.repository";
import {publishSafely} from "@/server/share/events/publishSafely";
import {PlanPurchaseSubmittedEvent} from "@/server/tenant/domain/events/planPurchaseSubmitted.event";
import {
    PlanOrderExpiredError,
    PlanOrderNotAwaitingPaymentError,
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseSlipInvalidError,
} from "@/server/tenant/domain/errors/tenant.error";
import {isOrderExpired} from "@/server/tenant/domain/services/planPurchaseOrder.service";
import {PLAN_PURCHASE_SLIP_FOLDER, PLATFORM_SLIP_BUCKET} from "@/server/share/constants/storageBuckets";

export interface TenantPlanPurchaseSlipAttachCommand {
    workSpaceId: string;
    purchaseId: string;
    slipUrl: string;
    note?: string;
    actorId: string;
}

// APP-18 — แนบสลิปเข้าใบสั่งซื้อที่ "รอชำระ" → "รอตรวจสอบ" แล้วแจ้ง platform admin (เหมือนการส่งสลิปเดิม)
// ยอดเงินมาจากใบที่ออกไว้ ไม่คำนวณใหม่ (Rule H) ดู docs/feature/launch/phase1-sales-launch.md § 3
export class TenantPlanPurchaseSlipAttachOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly eventBus: IEventBus,
        private readonly storageRepository: IStorageRepository,
    ) {
    }

    async execute(command: TenantPlanPurchaseSlipAttachCommand): Promise<{ id: string; tenantId: string; orderNo: string }> {
        // สลิปต้องเป็นไฟล์ที่ workspace ของผู้เรียกเองอัปโหลด (path = `${folder}/${workSpaceId}/...` ตาม
        // StorageSupabaseRepository.upload) — กันส่ง path ของ tenant อื่นมาให้ admin เปิดดู
        const ownSlipPrefix = `${PLAN_PURCHASE_SLIP_FOLDER}/${command.workSpaceId}/`;
        if (!command.slipUrl.startsWith(ownSlipPrefix) || command.slipUrl.includes('..')) {
            throw new TenantPlanPurchaseSlipInvalidError();
        }

        // ไฟล์ต้องอัปโหลดผ่าน server จริง (มีบันทึก) โดย workspace ผู้เรียก — ได้ SHA-256 ของไฟล์มาเทียบสลิปซ้ำ (A5)
        // ไม่มีบันทึก = ไม่ใช่ไฟล์ที่เราเก็บไว้ จึงไม่ลบอะไร ดู docs/fix/security/slip-upload-abuse.md
        const uploaded = await this.storageRepository.findUploadedObject(command.slipUrl, PLATFORM_SLIP_BUCKET);
        if (!uploaded || uploaded.scopeId !== command.workSpaceId) {
            throw new TenantPlanPurchaseSlipInvalidError();
        }

        try {
            return await this.attach(command, uploaded.sha256);
        } catch (error) {
            // แนบไม่สำเร็จ — ลบไฟล์ที่เพิ่งอัปโหลดไม่ให้ลอยอยู่ แต่เฉพาะ path ของผู้เรียกเอง (ผ่านเช็คด้านบนแล้ว) ที่ยังไม่มีใบไหน
            // อ้างถึง — ไฟล์ที่ถูกอ้างถึงคือหลักฐานการชำระของใบเก่า ห้ามลบ (security review #1: เดิม action ลบทุก path ที่ client ส่งมา)
            // ลบไม่สำเร็จไม่กลบ error เดิม
            await this.deleteUnreferencedSlip(command.slipUrl).catch(() => {});
            throw error;
        }
    }

    private async deleteUnreferencedSlip(slipPath: string): Promise<void> {
        if (await this.tenantRepository.isPlanPurchaseSlipReferenced(slipPath)) return;
        await this.storageRepository.delete(slipPath, PLATFORM_SLIP_BUCKET);
    }

    private async attach(command: TenantPlanPurchaseSlipAttachCommand, slipSha256: string): Promise<{ id: string; tenantId: string; orderNo: string }> {
        // tenant-scoped — ใบของ tenant อื่นตอบเหมือนไม่มีอยู่
        const order = await this.tenantRepository.findPlanPurchaseByWorkSpaceId(command.workSpaceId, command.purchaseId);
        if (!order) {
            throw new TenantPlanPurchaseNotFoundError();
        }
        if (order.status !== 'AWAITING_PAYMENT') {
            throw new PlanOrderNotAwaitingPaymentError();
        }
        const now = new Date();
        if (isOrderExpired(order, now)) {
            throw new PlanOrderExpiredError();
        }

        // conditional ใน update เดียว — ยกเลิก/หมดอายุแทรกเข้ามาหลังอ่าน การแนบแพ้และไม่แจ้งใคร
        const attached = await this.tenantRepository.attachPlanPurchaseSlip(
            order.id, {slipPath: command.slipUrl, slipBucket: PLATFORM_SLIP_BUCKET, note: command.note, slipSha256}, now,
        );
        if (!attached) {
            throw new PlanOrderNotAwaitingPaymentError();
        }

        // สลิปเป็นหลักฐานแล้ว — job เก็บกวาดห้ามแตะ (A6 Rule H) claim ไม่สำเร็จไม่ทำให้การแนบที่สำเร็จแล้วล้ม: job ยังเช็คว่ามีใบอ้างถึงก่อนลบ
        await this.storageRepository.claimUpload(command.slipUrl, PLATFORM_SLIP_BUCKET, now).catch(() => false);

        await publishSafely(this.eventBus, new PlanPurchaseSubmittedEvent(
            order.id, order.tenantId, order.tenantName, order.workSpaceId, order.workSpaceNames,
            order.planName, order.amount, order.submitterProfileId,
        ));
        return {id: order.id, tenantId: order.tenantId, orderNo: order.orderNo};
    }
}
