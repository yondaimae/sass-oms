import {IPlatformPaymentChannelRepository} from "@/server/tenant/domain/contracts/platformPaymentChannel.repository";

export interface SupportContact {
    lineOaUrl: string | null;
}

// ช่องทางติดต่อเจ้าหน้าที่ (LINE OA) บนหน้าแผน — ทุก role เห็นได้ จึงคืนแค่ลิงก์ ไม่คืนบัญชี/พร้อมเพย์ (อยู่ในใบสั่งซื้อเท่านั้น)
// อ่านสดจากค่าที่แอดมินตั้งที่ /admin/payment-settings (APP-01) ไม่ cache
export class TenantSupportContactReadOrchestrator {
    constructor(private readonly platformPaymentChannelRepository: IPlatformPaymentChannelRepository) {
    }

    async execute(): Promise<SupportContact> {
        const setting = await this.platformPaymentChannelRepository.findPaymentSetting();
        return {lineOaUrl: setting?.lineOaUrl ?? null};
    }
}
