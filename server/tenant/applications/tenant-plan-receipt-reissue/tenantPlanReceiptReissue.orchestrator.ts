import {IPlanReceiptRepository, PlanReceipt} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {IPlatformSellerRepository} from "@/server/tenant/domain/contracts/platformSeller.repository";
import {IProfileContactRepository} from "@/server/tenant/domain/contracts/profileContact.repository";
import {toReceiptSeller} from "@/server/tenant/domain/services/planReceipt.service";
import {
    PlanReceiptActiveExistsError,
    PlanReceiptReissueNotAllowedError,
    TenantPlanPurchaseNotFoundError,
} from "@/server/tenant/domain/errors/tenant.error";

export interface TenantPlanReceiptReissueCommand {
    purchaseId: string;
    actorId: string; // platform admin จาก session
}

// D4 — ออกใบเสร็จใหม่แทนใบที่ void: เลขใหม่, snapshot ผู้ขาย/ผู้ซื้อ ณ ตอนนี้, อ้างถึงใบเดิม — แผนของลูกค้าไม่เปลี่ยน
// D2 — ใบที่อนุมัติก่อนมีระบบใบเสร็จ (ไม่เคยมีใบ) ออกให้ไม่ได้ docs/feature/tenant/plan-purchase-receipt.md
export class TenantPlanReceiptReissueOrchestrator {
    constructor(
        private readonly planReceiptRepository: IPlanReceiptRepository,
        private readonly tenantRepository: ITenantRepository,
        private readonly sellerRepository: IPlatformSellerRepository,
        private readonly profileContactRepository: IProfileContactRepository,
    ) {
    }

    async execute(command: TenantPlanReceiptReissueCommand): Promise<PlanReceipt> {
        const purchase = await this.tenantRepository.findPlanPurchaseById(command.purchaseId);
        if (!purchase) {
            throw new TenantPlanPurchaseNotFoundError();
        }
        if (purchase.status !== 'APPROVED') {
            throw new PlanReceiptReissueNotAllowedError();
        }
        const receipts = await this.planReceiptRepository.listByPurchase(command.purchaseId);
        if (receipts.some((receipt) => receipt.voidedAt === null)) {
            throw new PlanReceiptActiveExistsError();
        }
        const replaced = receipts[0]; // ใบล่าสุด (void แล้วทั้งหมด)
        if (!replaced) {
            throw new PlanReceiptReissueNotAllowedError();
        }

        const seller = toReceiptSeller(await this.sellerRepository.findSellerProfile());
        const [owner] = await this.profileContactRepository.findContactsByIds([purchase.submitterProfileId]);
        const issued = await this.planReceiptRepository.reissue(
            command.purchaseId,
            {seller, buyerOwnerName: owner?.name?.trim() || '-', issuedBy: command.actorId},
            replaced.id,
        );
        if (issued === 'ACTIVE_EXISTS') {
            throw new PlanReceiptActiveExistsError();
        }
        return issued;
    }
}
