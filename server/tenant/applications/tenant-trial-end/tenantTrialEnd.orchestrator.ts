import {ITenantTrialRepository} from "@/server/tenant/domain/repositories/tenantTrial.repository";

export interface TenantTrialEndCommand {
    workSpaceId: string;
}

// C2 — alias ของกล่องจดหมายเดียวกันยืนยันอีเมลไปก่อนแล้ว: จบ trial ของ tenant นี้ทันที (เฉพาะที่ยัง TRIALING — ไม่แตะลูกค้าที่จ่ายเงิน)
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class TenantTrialEndOrchestrator {
    constructor(private readonly tenantTrialRepository: ITenantTrialRepository) {
    }

    async execute(command: TenantTrialEndCommand): Promise<{ ended: boolean }> {
        return {ended: await this.tenantTrialRepository.endTrialByWorkSpaceId(command.workSpaceId, new Date())};
    }
}
