import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {IStorageRepository} from "@/server/tenant/domain/contracts/storage.repository";
import {PLATFORM_SLIP_BUCKET} from "@/server/share/constants/storageBuckets";

export interface TenantPlanSlipCleanupRunResult {
    deleted: number;
    kept: number;
}

// สลิปที่อัปโหลดแล้วไม่ได้แนบภายในเวลานี้ = ทิ้งแล้ว (ฟอร์มอัปโหลด+แนบในการกดครั้งเดียว)
const UNCLAIMED_SLIP_TTL_HOURS = 24;
const BATCH_SIZE = 100;
// กันรอบเดียววนไม่จบ (เช่น claim ล้มเหลวซ้ำ แถวเดิมจึงถูก list ทุกรอบ) — ที่เหลือไปต่อพรุ่งนี้
const MAX_BATCHES = 10;

// A6 — job รายวันเก็บกวาดสลิปค่าแผนที่อัปโหลดแล้วไม่ได้แนบ: ไฟล์ที่ไม่มีใบอ้างถึงลบ (ไฟล์+บันทึก), ไฟล์ที่มีใบอ้างถึงคือหลักฐาน
// การชำระ — ไม่ลบ แค่ claim ให้ไม่ถูก list อีก (เกิดเมื่อ claim ตอนแนบล้มเหลว) ดู docs/fix/security/slip-upload-abuse.md
export class TenantPlanSlipCleanupRunOrchestrator {
    constructor(
        private readonly tenantRepository: Pick<ITenantRepository, 'findReferencedPlanPurchaseSlips'>,
        private readonly storageRepository: Pick<IStorageRepository, 'listUnclaimedUploads' | 'claimUpload' | 'purgeUnclaimedUploads'>,
    ) {
    }

    async execute(now: Date): Promise<TenantPlanSlipCleanupRunResult> {
        const cutoff = new Date(now.getTime() - UNCLAIMED_SLIP_TTL_HOURS * 60 * 60 * 1000);
        const result = {deleted: 0, kept: 0};

        for (let batch = 0; batch < MAX_BATCHES; batch++) {
            const paths = await this.storageRepository.listUnclaimedUploads(PLATFORM_SLIP_BUCKET, cutoff, BATCH_SIZE);
            if (paths.length === 0) break;

            const referenced = new Set(await this.tenantRepository.findReferencedPlanPurchaseSlips(paths));
            // ไม่เกิน BATCH_SIZE ต่อรอบ และแทบไม่เกิด (claim ตอนแนบล้มเหลว) — วนทีละไฟล์ได้
            for (const path of referenced) {
                await this.storageRepository.claimUpload(path, PLATFORM_SLIP_BUCKET, now);
            }
            result.kept += referenced.size;

            const orphans = paths.filter((path) => !referenced.has(path));
            if (orphans.length > 0) {
                result.deleted += (await this.storageRepository.purgeUnclaimedUploads(PLATFORM_SLIP_BUCKET, orphans)).deleted;
            }
            if (paths.length < BATCH_SIZE && orphans.length === paths.length) break;
        }
        return result;
    }
}
