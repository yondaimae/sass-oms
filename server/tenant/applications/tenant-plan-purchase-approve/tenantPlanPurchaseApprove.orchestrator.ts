import {ITenantRepository, PlanPurchaseRecord} from "@/server/tenant/domain/repositories/tenant.repository";
import {IEventBus} from "@/server/share/events/domain/eventBus.interface";
import {publishSafely} from "@/server/share/events/publishSafely";
import {PlanPurchaseReviewedEvent} from "@/server/tenant/domain/events/planPurchaseReviewed.event";
import {IPlatformSellerRepository} from "@/server/tenant/domain/contracts/platformSeller.repository";
import {IProfileContactRepository} from "@/server/tenant/domain/contracts/profileContact.repository";
import {toReceiptSeller} from "@/server/tenant/domain/services/planReceipt.service";
import {
    PlanChangedSincePurchaseError,
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseNotPendingError,
} from "@/server/tenant/domain/errors/tenant.error";

export interface TenantPlanPurchaseApproveCommand {
    purchaseId: string;
    reviewerId: string;
}

export interface TenantPlanPurchaseApproveResult {
    purchase: PlanPurchaseRecord;
    currentPeriodEnd: Date;
    receiptNo: string; // ใบเสร็จรับเงินที่ออกพร้อมการอนุมัติ docs/feature/tenant/plan-purchase-receipt.md
}

export class TenantPlanPurchaseApproveOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly eventBus: IEventBus,
        private readonly sellerRepository: IPlatformSellerRepository,
        private readonly profileContactRepository: IProfileContactRepository,
    ) {
    }

    async execute(command: TenantPlanPurchaseApproveCommand): Promise<TenantPlanPurchaseApproveResult> {
        const purchase = await this.tenantRepository.findPlanPurchaseById(command.purchaseId);
        if (!purchase) {
            throw new TenantPlanPurchaseNotFoundError();
        }
        if (purchase.status !== 'PENDING') {
            throw new TenantPlanPurchaseNotPendingError();
        }

        // D5 — ใบเสร็จต้องมีข้อมูลผู้ขายครบ: ไม่ครบ = ไม่อนุมัติ (ใบสั่งซื้อยังรอตรวจสอบ) — อ่านข้าม domain ก่อนเปิด transaction
        // ผู้ขาย/ชื่อเจ้าของ ณ ตอนนี้ถูก snapshot ลงใบเสร็จ docs/feature/tenant/plan-purchase-receipt.md
        const seller = toReceiptSeller(await this.sellerRepository.findSellerProfile());
        const [owner] = await this.profileContactRepository.findContactsByIds([purchase.submitterProfileId]);
        const receipt = {seller, buyerOwnerName: owner?.name?.trim() || '-', issuedBy: command.reviewerId};

        // repository claim แถวแบบมีเงื่อนไข status ใน transaction เดียวกับที่ activate tenant — null = admin คนอื่นตัดสินไปก่อนแล้ว,
        // 'PLAN_CHANGED' = แผนของ tenant ไม่ตรงกับ fromPlanId ที่ snapshot ไว้ตอน submit แล้ว (มีรายการอื่นถูก approve แซงไปก่อน)
        const approved = await this.tenantRepository.approvePlanPurchase(command.purchaseId, command.reviewerId, receipt);
        if (approved === 'PLAN_CHANGED') {
            throw new PlanChangedSincePurchaseError();
        }
        if (!approved) {
            throw new TenantPlanPurchaseNotPendingError();
        }

        await publishSafely(this.eventBus, new PlanPurchaseReviewedEvent(
            purchase.id, purchase.tenantId, purchase.tenantName, 'APPROVED', purchase.planName,
            approved.currentPeriodEnd, null, purchase.submitterProfileId,
        ));
        return {purchase, currentPeriodEnd: approved.currentPeriodEnd, receiptNo: approved.receiptNo};
    }
}
