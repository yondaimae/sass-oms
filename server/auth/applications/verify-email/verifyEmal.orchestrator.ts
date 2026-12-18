import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {VerifyEmailCommand} from "@/server/auth/applications/dto/verifyEmail.dto";
import {VerifyEmailInvalidError} from "@/server/auth/domain/errors/auth.error";
import {ITrialClaimRepository} from "@/server/auth/domain/repositories/trialClaim.repository";
import {TrialIdentityService} from "@/server/auth/domain/services/trialIdentity.service";
import {IMemberShipRepository} from "@/server/auth/domain/contracts/memberShip.repository";
import {ITenantTrialRepository} from "@/server/auth/domain/contracts/tenantTrial.repository";

// ยืนยันอีเมลจากลิงก์ "Confirm signup" (template ชี้ /verify-email/{{ .TokenHash }}) — เรียกเมื่อผู้ใช้กดปุ่มเท่านั้น (C1)
// C2: จองสิทธิ์ trial ของกล่องจดหมายเมื่อพิสูจน์ความเป็นเจ้าของแล้วเท่านั้น — alias ที่ยืนยันทีหลังถูกจบ trial (ยังซื้อแผนได้)
// ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class VerifyEmailOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly trialClaimRepository: ITrialClaimRepository,
        private readonly trialIdentity: TrialIdentityService,
        private readonly memberShipRepository: Pick<IMemberShipRepository, 'findFirst'>,
        private readonly tenantTrialRepository: ITenantTrialRepository,
    ) {
    }

    async execute(command: VerifyEmailCommand): Promise<string> {
        const user = await this.authRepository.verifyEmail(command);
        if (!user) {
            throw new VerifyEmailInvalidError();
        }
        const won = await this.trialClaimRepository.claim(this.trialIdentity.hashOf(user.email));
        if (!won) {
            // บัญชีที่สมัครเองมี membership เดียว (OWNER ของ workspace ที่สร้างตอนสมัคร) — tenant จบเฉพาะที่ยัง TRIALING
            const membership = await this.memberShipRepository.findFirst(user.id);
            if (membership) await this.tenantTrialRepository.endTrialIfTrialing(membership.workspaceId);
        }
        return user.id;
    }
}
