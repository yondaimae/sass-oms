import {IPlatformAdminRecipientRepository} from "@/server/notification/domain/contracts/platformAdminRecipient.repository";
import {IPlatformPaymentChannelRepository} from "@/server/tenant/domain/contracts/platformPaymentChannel.repository";
import {
    IPlatformSellerRepository,
    PlatformSellerProfile,
} from "@/server/tenant/domain/contracts/platformSeller.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {
    PlatformAdminListContactsUseCase,
} from "@/server/platformAdmin/applications/platform-admin-list-contacts/platformAdminListContacts.usecase";
import {
    PlatformPaymentSettingReadUseCase,
} from "@/server/platformAdmin/applications/platform-payment-setting-read/platformPaymentSettingRead.usecase";

// Public Service (Local adapter) ของ platformAdmin domain — ทุก method ผ่าน UseCase เสมอ (ได้ audit log เหมือน action อื่น)
// ห้ามห่อ cache (ช่องทางรับเงินต้องเป็นค่าล่าสุดเสมอ — architecture/publicServiceCache.spec.ts)
export class PlatformAdminPublicService implements IPlatformAdminRecipientRepository, IPlatformPaymentChannelRepository, IPlatformSellerRepository {
    constructor(
        private readonly platformAdminListContactsUseCase: PlatformAdminListContactsUseCase,
        private readonly platformPaymentSettingReadUseCase: PlatformPaymentSettingReadUseCase,
    ) {
    }

    listPlatformAdminRecipients() {
        const {traceId, audit} = getAuditContext();
        return this.platformAdminListContactsUseCase.handle(traceId, audit);
    }

    findPaymentSetting() {
        const {traceId, audit} = getAuditContext();
        return this.platformPaymentSettingReadUseCase.handle(traceId, audit);
    }

    // ผู้ขายบนใบเสร็จรับเงิน — อ่านแถวเดียวกับช่องทางรับเงินผ่าน read use case เดิม (ค่าสด ไม่ cache) docs/feature/tenant/plan-purchase-receipt.md
    async findSellerProfile(): Promise<PlatformSellerProfile | null> {
        const {traceId, audit} = getAuditContext();
        const setting = await this.platformPaymentSettingReadUseCase.handle(traceId, audit);
        if (!setting) return null;
        return {
            brandName: setting.sellerBrandName,
            legalName: setting.sellerLegalName,
            address: setting.sellerAddress,
            email: setting.sellerEmail,
            lineId: setting.sellerLineId,
        };
    }
}
