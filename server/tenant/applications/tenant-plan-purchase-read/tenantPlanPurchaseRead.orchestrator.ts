import {ITenantRepository, PlanPurchaseStatusValue} from "@/server/tenant/domain/repositories/tenant.repository";
import {
    IPlatformPaymentChannelRepository,
    PlatformPaymentChannel,
} from "@/server/tenant/domain/contracts/platformPaymentChannel.repository";
import {TenantPlanPurchaseNotFoundError} from "@/server/tenant/domain/errors/tenant.error";
import {isOrderExpired} from "@/server/tenant/domain/services/planPurchaseOrder.service";
import {PlanChangeKind} from "@/server/tenant/domain/services/planChangePricing.service";
import {
    IPlatformSellerRepository,
    PlatformSellerProfile,
} from "@/server/tenant/domain/contracts/platformSeller.repository";
import {IProfileContactRepository} from "@/server/tenant/domain/contracts/profileContact.repository";
import {IPlanReceiptRepository, PlanReceiptPaymentMethod} from "@/server/tenant/domain/repositories/planReceipt.repository";

export interface TenantPlanPurchaseReadCommand {
    workSpaceId: string;
    purchaseId: string;
}

// ใบสั่งซื้อสำหรับ owner — ตั้งใจไม่มีข้อมูลภายใน (slip path/bucket, ผู้ส่ง, ผู้ตรวจ, ชื่อ tenant) เหมือน PlanPurchaseHistoryItem
export interface PlanOrderDetail {
    id: string;
    orderNo: string;
    status: PlanPurchaseStatusValue;
    isExpired: boolean;
    planName: string;
    fromPlanName: string | null;
    kind: PlanChangeKind;
    amount: number;
    listPrice: number | null;
    creditAmount: number;
    billingPeriodDays: number;
    createdAt: Date;
    expiresAt: Date | null;
    slipSubmittedAt: Date | null;
    hasSlip: boolean;
    rejectReason: string | null;
    reviewedAt: Date | null;
    // ผู้ซื้อ = หอที่ออกใบ + owner ที่ออกใบ; ช่วงวันที่จริงมีค่าหลังอนุมัติ; ใบเสร็จที่ยังใช้ได้ (null = ยังไม่อนุมัติ/อนุมัติก่อนมีใบเสร็จ)
    // docs/feature/tenant/plan-purchase-receipt.md
    buyer: { dormName: string; ownerName: string };
    periodStart: Date | null;
    periodEnd: Date | null;
    fromPeriodEnd: Date | null;
    paymentMethod: PlanReceiptPaymentMethod;
    activeReceiptNo: string | null;
}

export interface TenantPlanPurchaseReadResult {
    order: PlanOrderDetail;
    paymentChannel: PlatformPaymentChannel | null;
    seller: PlatformSellerProfile | null; // ผู้ขาย ณ ตอนนี้ (ใบเสร็จใช้ค่าที่ snapshot ไว้ตอนออก)
}

// APP-18 — หน้าใบสั่งซื้อ: ใบ + ช่องทางชำระของแพลตฟอร์ม (APP-01) ในคำตอบเดียว docs/feature/launch/phase1-sales-launch.md § 3
export class TenantPlanPurchaseReadOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly platformPaymentChannelRepository: IPlatformPaymentChannelRepository,
        private readonly sellerRepository: IPlatformSellerRepository,
        private readonly profileContactRepository: IProfileContactRepository,
        private readonly planReceiptRepository: IPlanReceiptRepository,
    ) {
    }

    async execute(command: TenantPlanPurchaseReadCommand): Promise<TenantPlanPurchaseReadResult> {
        const record = await this.tenantRepository.findPlanPurchaseByWorkSpaceId(command.workSpaceId, command.purchaseId);
        if (!record) {
            throw new TenantPlanPurchaseNotFoundError();
        }
        const [paymentChannel, seller, [owner], receipts] = await Promise.all([
            this.platformPaymentChannelRepository.findPaymentSetting(),
            this.sellerRepository.findSellerProfile(),
            this.profileContactRepository.findContactsByIds([record.submitterProfileId]),
            record.status === 'APPROVED'
                ? this.planReceiptRepository.listByPurchaseForWorkSpace(command.workSpaceId, command.purchaseId)
                : Promise.resolve([]),
        ]);
        return {
            order: {
                id: record.id,
                orderNo: record.orderNo,
                status: record.status,
                isExpired: isOrderExpired(record, new Date()),
                planName: record.planName,
                fromPlanName: record.fromPlanName,
                kind: record.kind,
                amount: record.amount,
                listPrice: record.listPrice,
                creditAmount: record.creditAmount,
                billingPeriodDays: record.billingPeriodDays,
                createdAt: record.createdAt,
                expiresAt: record.expiresAt,
                slipSubmittedAt: record.slipSubmittedAt,
                hasSlip: record.slipPath !== null,
                rejectReason: record.rejectReason,
                reviewedAt: record.reviewedAt,
                buyer: {dormName: record.workSpaceName ?? '-', ownerName: owner?.name ?? '-'},
                periodStart: record.periodStart,
                periodEnd: record.periodEnd,
                fromPeriodEnd: record.fromPeriodEnd,
                paymentMethod: 'BANK_TRANSFER',
                activeReceiptNo: receipts.find((receipt) => receipt.voidedAt === null)?.receiptNo ?? null,
            },
            paymentChannel,
            seller,
        };
    }
}
