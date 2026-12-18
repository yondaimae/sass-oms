import {
    ITenantRepository,
    PlanPurchaseRecord,
    PlanPurchaseStatusValue,
} from "@/server/tenant/domain/repositories/tenant.repository";
import {IStorageRepository} from "@/server/tenant/domain/contracts/storage.repository";
import {IProfileContactRepository} from "@/server/tenant/domain/contracts/profileContact.repository";

const SLIP_URL_EXPIRES_IN_SECONDS = 60 * 60;

export interface TenantPlanPurchaseReviewListCommand {
    status: PlanPurchaseStatusValue;
    skip: number;
    take: number;
}

export interface PlanPurchaseReviewItem extends PlanPurchaseRecord {
    slipSignedUrl: string | null;
    // คนที่ส่งสลิป — ชื่อ tenant เป็น 'Default' เสมอ (signup ตั้งให้ ไม่มีใครแก้) admin จึงใช้ชื่อ+อีเมลคนส่งระบุตัวลูกค้า/จับคู่กับสลิปโอนเงิน
    submitter: { name: string; email: string } | null;
    // A5 — เลขที่ใบอื่น (ทุก tenant ทุกสถานะ) ที่แนบสลิปไฟล์เดียวกัน (SHA-256 ตรงกัน) — ว่าง = ไม่พบซ้ำ ดู docs/fix/security/slip-upload-abuse.md
    duplicateSlipOrderNos: string[];
}

export class TenantPlanPurchaseReviewListOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly storageRepository: IStorageRepository,
        private readonly profileContactRepository: IProfileContactRepository,
    ) {
    }

    async execute(command: TenantPlanPurchaseReviewListCommand): Promise<{ items: PlanPurchaseReviewItem[]; total: number }> {
        const {items, total} = await this.tenantRepository.listPlanPurchases(command);

        // sign เฉพาะ path ของแถวที่ list คืนเท่านั้น (ไม่มี path อิสระจาก client) และใช้ bucket ของแต่ละแถว — แถวเก่าอยู่ใน
        // 'slips' แถวใหม่อยู่ใน 'platFormSlip' — 1 batch call ต่อ bucket แทน loop ทีละแถว
        const pathsByBucket = new Map<string, string[]>();
        for (const item of items) {
            // คิวตรวจ (PENDING) มีสลิปเสมอ — แท็บอื่นอาจมีใบที่ยังไม่แนบ (APP-18) ข้ามไป
            if (!item.slipPath) continue;
            const paths = pathsByBucket.get(item.slipBucket) ?? [];
            paths.push(item.slipPath);
            pathsByBucket.set(item.slipBucket, paths);
        }
        const signedUrlByKey = new Map<string, string | null>();
        for (const [bucket, paths] of pathsByBucket) {
            const signed = await this.storageRepository.createSignedUrls(paths, bucket, SLIP_URL_EXPIRES_IN_SECONDS);
            for (const result of signed) {
                signedUrlByKey.set(`${bucket}:${result.path}`, result.signedUrl);
            }
        }

        const submitterById = await this.loadSubmitters(items);
        const duplicatesOf = await this.loadDuplicateSlips(items);

        return {
            items: items.map((item) => ({
                ...item,
                slipSignedUrl: item.slipPath ? (signedUrlByKey.get(`${item.slipBucket}:${item.slipPath}`) ?? null) : null,
                submitter: submitterById.get(item.submitterProfileId) ?? null,
                duplicateSlipOrderNos: duplicatesOf(item),
            })),
            total,
        };
    }

    // 1 batch call ต่อหน้า (hash ไม่ซ้ำ) — ไม่กลืน error: คำเตือนที่หายไปเงียบๆ คือสลิปซ้ำที่ admin มองไม่เห็น
    private async loadDuplicateSlips(items: PlanPurchaseRecord[]): Promise<(item: PlanPurchaseRecord) => string[]> {
        const hashes = Array.from(new Set(items.map((item) => item.slipSha256).filter((hash): hash is string => hash !== null)));
        if (hashes.length === 0) return () => [];
        const orders = await this.tenantRepository.findPlanPurchasesBySlipSha256(hashes);
        return (item) => item.slipSha256 === null ? [] : orders
            .filter((order) => order.slipSha256 === item.slipSha256 && order.id !== item.id)
            .map((order) => order.orderNo);
    }

    // 1 batch call ต่อหน้า (id ไม่ซ้ำ) — เป็นข้อมูลเสริม ค้นไม่ได้/ล้มเหลวไม่ทำให้ทั้งรายการโหลดไม่ขึ้น (แสดงเป็นไม่ทราบผู้ส่ง)
    private async loadSubmitters(items: PlanPurchaseRecord[]): Promise<Map<string, { name: string; email: string }>> {
        const ids = Array.from(new Set(items.map((item) => item.submitterProfileId)));
        if (ids.length === 0) return new Map();
        try {
            const contacts = await this.profileContactRepository.findContactsByIds(ids);
            return new Map(contacts.map((contact) => [contact.id, {name: contact.name, email: contact.email}]));
        } catch {
            return new Map();
        }
    }
}
