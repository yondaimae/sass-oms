import {IPaymentSetupSettingRepository} from "@/server/billing/domain/repositories/paymentSetupSetting.repository";
import {PaymentSetupSkipCommand} from "@/server/billing/applications/dto/paymentMethod.dto";

// K9-1 — ผู้ใช้ทดลองยังไม่อยากใส่บัญชี/พร้อมเพย์ก่อนเชื่อใจ: ข้ามขั้นนี้แล้วตั้งค่าครั้งแรกจบได้ ใส่ทีหลังได้เสมอ
// ไม่บล็อกอะไรถ้าไม่มีช่องทาง (owner decision 2026-12-08) — ดู docs/keen/k9-onboarding-skip-payment-plan.md
export class PaymentSetupSkipOrchestrator {
    constructor(private readonly paymentSetupSettingRepository: IPaymentSetupSettingRepository) {
    }

    async execute(command: PaymentSetupSkipCommand): Promise<void> {
        await this.paymentSetupSettingRepository.markSkipped(command.workSpaceId, command.actorId);
    }
}
