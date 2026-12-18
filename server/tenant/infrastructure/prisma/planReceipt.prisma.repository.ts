import {
    IPlanReceiptRepository,
    PlanReceipt,
    PlanReceiptIssueInput,
} from "@/server/tenant/domain/repositories/planReceipt.repository";
import {formatReceiptNo} from "@/server/tenant/domain/services/planReceipt.service";
import {ITransactionClient, Prisma, PrismaClient} from "@/server/share/libs/prisma";
import {readPII, writePII} from "@/server/share/libs/crypto/piiField";

type PrismaClientLike = PrismaClient | ITransactionClient;

// ใบเสร็จรับเงินค่าแผน — docs/feature/tenant/plan-purchase-receipt.md
// แถวใน DB แก้/ลบไม่ได้ (trigger ใน migration 20261121090000_plan_purchase_receipt) — repository นี้จึงมีแค่ insert + void
const TABLE = 'PlanPurchaseReceipt';
const COUNTER_ID = 'default';

type ReceiptRow = Prisma.PlanPurchaseReceiptGetPayload<object>;

// เลขถัดไป — UPDATE แถวเดียวของ counter ถือ row lock จนจบ transaction: การอนุมัติพร้อมกัน (ทุก replica) เข้าคิวที่นี่,
// transaction ที่ rollback คืนเลขให้คนถัดไป (ไม่มีเลขข้าม ต่างจาก SEQUENCE ของ PO)
export const nextReceiptNumber = async (tx: ITransactionClient): Promise<number> => {
    const counter = await tx.planReceiptCounter.update({
        where: {id: COUNTER_ID},
        data: {lastNo: {increment: 1}},
        select: {lastNo: true},
    });
    return counter.lastNo;
};

// ออกใบเสร็จของใบสั่งซื้อที่อนุมัติแล้ว ใน transaction ของผู้เรียก (อนุมัติ หรือออกใบใหม่) — แผน/ยอด/ช่วงวันที่/ชื่อหอ อ่านจากใบสั่งซื้อใน tx เดียวกัน
export const issuePlanReceiptInTx = async (
    tx: ITransactionClient,
    purchaseId: string,
    input: PlanReceiptIssueInput,
    replacesReceiptId: string | null = null,
): Promise<PlanReceipt> => {
    const purchase = await tx.tenantPlanPurchase.findUniqueOrThrow({
        where: {id: purchaseId},
        select: {
            tenantId: true, workSpaceId: true, orderNo: true, kind: true, billingPeriodDays: true, amount: true, listPrice: true,
            creditAmount: true, slipSubmittedAt: true, reviewedAt: true, periodStart: true, periodEnd: true, status: true,
            plan: {select: {name: true}},
            tenant: {select: {workspaces: {where: {deletedAt: null}, select: {id: true, name: true}, orderBy: {createdAt: 'asc'}}}},
        },
    });
    if (purchase.status !== 'APPROVED' || !purchase.periodStart || !purchase.periodEnd || !purchase.reviewedAt) {
        throw new Error(`purchase ${purchaseId} is not an approved purchase with a stored period`);
    }
    const workspaces = purchase.tenant.workspaces;
    const dormName = (workspaces.find((workspace) => workspace.id === purchase.workSpaceId) ?? workspaces[0])?.name ?? '-';

    const receiptNo = formatReceiptNo(await nextReceiptNumber(tx));
    const row = await tx.planPurchaseReceipt.create({
        data: {
            receiptNo,
            purchaseId,
            tenantId: purchase.tenantId,
            issuedBy: input.issuedBy,
            sellerBrandName: input.seller.brandName,
            sellerLegalName: writePII(input.seller.legalName)!,
            sellerAddress: writePII(input.seller.address)!,
            sellerEmail: writePII(input.seller.email),
            sellerLineId: writePII(input.seller.lineId),
            buyerDormName: dormName,
            buyerOwnerName: writePII(input.buyerOwnerName)!,
            orderNo: purchase.orderNo,
            planName: purchase.plan.name,
            kind: purchase.kind,
            periodStart: purchase.periodStart,
            periodEnd: purchase.periodEnd,
            billingPeriodDays: purchase.billingPeriodDays,
            // แถวก่อน APP-18 ไม่มี listPrice — ราคาเต็ม = ยอดที่โอน + ส่วนลด
            listPrice: purchase.listPrice ?? purchase.amount.plus(purchase.creditAmount),
            creditAmount: purchase.creditAmount,
            amount: purchase.amount,
            slipSubmittedAt: purchase.slipSubmittedAt,
            paidAt: purchase.reviewedAt,
            replacesReceiptId,
        },
    });
    return toDomain(row);
};

const toDomain = (row: ReceiptRow): PlanReceipt => ({
    id: row.id,
    receiptNo: row.receiptNo,
    purchaseId: row.purchaseId,
    tenantId: row.tenantId,
    issuedAt: row.issuedAt,
    seller: {
        brandName: row.sellerBrandName,
        legalName: readPII(row.sellerLegalName, {table: TABLE, field: 'sellerLegalName'}) ?? '',
        address: readPII(row.sellerAddress, {table: TABLE, field: 'sellerAddress'}) ?? '',
        email: readPII(row.sellerEmail, {table: TABLE, field: 'sellerEmail'}),
        lineId: readPII(row.sellerLineId, {table: TABLE, field: 'sellerLineId'}),
    },
    buyer: {
        dormName: row.buyerDormName,
        ownerName: readPII(row.buyerOwnerName, {table: TABLE, field: 'buyerOwnerName'}) ?? '',
    },
    orderNo: row.orderNo,
    planName: row.planName,
    kind: row.kind,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    billingPeriodDays: row.billingPeriodDays,
    listPrice: row.listPrice.toNumber(),
    creditAmount: row.creditAmount.toNumber(),
    amount: row.amount.toNumber(),
    paymentMethod: 'BANK_TRANSFER',
    slipSubmittedAt: row.slipSubmittedAt,
    paidAt: row.paidAt,
    replacesReceiptId: row.replacesReceiptId,
    voidedAt: row.voidedAt,
    voidReason: row.voidReason,
});

// ใบล่าสุดก่อน — issuedAt อาจเท่ากันใน transaction เดียว จึงเรียงเลขใบรองด้วย (เลขยาวขึ้นได้ → เทียบตัวเลขฝั่งโค้ด)
const newestFirst = (rows: ReceiptRow[]) =>
    rows.map(toDomain).sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime() || Number(b.receiptNo.slice(2)) - Number(a.receiptNo.slice(2)));

export class PlanReceiptPrismaRepository implements IPlanReceiptRepository {
    constructor(private readonly client: PrismaClientLike) {
    }

    public async listByPurchaseForWorkSpace(workSpaceId: string, purchaseId: string): Promise<PlanReceipt[]> {
        // ใบสั่งซื้อและหอเป็นของ tenant domain เอง — กรองด้วย tenant ของ workspace ใน query เดียว ใบของ tenant อื่นได้ []
        const rows = await this.client.planPurchaseReceipt.findMany({
            where: {purchaseId, purchase: {deletedAt: null, tenant: {workspaces: {some: {id: workSpaceId}}}}},
        });
        return newestFirst(rows);
    }

    public async listByPurchase(purchaseId: string): Promise<PlanReceipt[]> {
        return newestFirst(await this.client.planPurchaseReceipt.findMany({where: {purchaseId}}));
    }

    public async voidReceipt(receiptId: string, actorId: string, reason: string): Promise<PlanReceipt | null | 'ALREADY_VOID'> {
        const voided = await this.client.planPurchaseReceipt.updateMany({
            where: {id: receiptId, voidedAt: null},
            data: {voidedAt: new Date(), voidedBy: actorId, voidReason: reason},
        });
        const row = await this.client.planPurchaseReceipt.findUnique({where: {id: receiptId}});
        if (!row) return null;
        return voided.count === 0 ? 'ALREADY_VOID' : toDomain(row);
    }

    public async reissue(purchaseId: string, input: PlanReceiptIssueInput, replacesReceiptId: string | null): Promise<PlanReceipt | 'ACTIVE_EXISTS'> {
        return this.inTransaction(async (tx) => {
            // lock ใบสั่งซื้อก่อนตรวจ — แอดมิน 2 คนกดออกใบใหม่พร้อมกันได้ใบเดียว (partial unique index เป็นด่านสุดท้าย)
            await tx.$queryRaw`SELECT 1 FROM "tenant"."TenantPlanPurchase" WHERE "id" = ${purchaseId} FOR UPDATE`;
            const active = await tx.planPurchaseReceipt.count({where: {purchaseId, voidedAt: null}});
            if (active > 0) return 'ACTIVE_EXISTS';
            return issuePlanReceiptInTx(tx, purchaseId, input, replacesReceiptId);
        });
    }

    // repository ที่สร้างด้วย tx ของผู้เรียก (integration test) อยู่ใน transaction อยู่แล้ว — ใช้ tx นั้นต่อ ไม่เปิดซ้อน
    private inTransaction<T>(fn: (tx: ITransactionClient) => Promise<T>): Promise<T> {
        if ('$transaction' in this.client) {
            return (this.client as PrismaClient).$transaction(fn, {timeout: 15000, maxWait: 10000});
        }
        return fn(this.client);
    }
}
