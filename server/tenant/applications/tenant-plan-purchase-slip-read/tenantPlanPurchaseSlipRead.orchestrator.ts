import {ITenantRepository} from "@/server/tenant/domain/repositories/tenant.repository";
import {IStorageRepository} from "@/server/tenant/domain/contracts/storage.repository";
import {
    TenantPlanPurchaseNotFoundError,
    TenantPlanPurchaseSlipUnavailableError,
} from "@/server/tenant/domain/errors/tenant.error";

// อายุสั้น — sign ตอน owner กดดูเท่านั้น ไม่ใช่ลิงก์ที่ฝังไว้ในหน้า
const SLIP_URL_EXPIRES_IN_SECONDS = 5 * 60;

export interface TenantPlanPurchaseSlipReadCommand {
    workSpaceId: string;
    purchaseId: string;
}

export class TenantPlanPurchaseSlipReadOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly storageRepository: IStorageRepository,
    ) {
    }

    async execute(command: TenantPlanPurchaseSlipReadCommand): Promise<{ signedUrl: string }> {
        // path/bucket มาจากแถวที่หาแบบ tenant-scoped เท่านั้น — client ส่งได้แค่ purchaseId
        const slip = await this.tenantRepository.findPlanPurchaseSlipByWorkSpaceId(command.workSpaceId, command.purchaseId);
        if (!slip) {
            throw new TenantPlanPurchaseNotFoundError();
        }

        let signedUrl: string;
        try {
            signedUrl = await this.storageRepository.createSignedUrl(slip.slipPath, slip.slipBucket, SLIP_URL_EXPIRES_IN_SECONDS);
        } catch {
            throw new TenantPlanPurchaseSlipUnavailableError();
        }
        if (!signedUrl) {
            throw new TenantPlanPurchaseSlipUnavailableError();
        }
        return {signedUrl};
    }
}
