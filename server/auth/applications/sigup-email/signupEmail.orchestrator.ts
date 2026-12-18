import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {SignUpEmailCommand} from "@/server/auth/applications/dto/signup.dto";
import {ITenantRepository} from "@/server/auth/domain/contracts/tenant.repository";
import {IProfileRepository} from "@/server/auth/domain/contracts/profile.repository";
import {IWorkSpaceRepository} from "@/server/auth/domain/contracts/workSpace.repository";
import {IAuthAttemptRepository} from "@/server/auth/domain/repositories/authAttempt.repository";
import {AuthRateLimitPolicy} from "@/server/auth/domain/services/authRateLimit.service";
import {ITrialClaimRepository} from "@/server/auth/domain/repositories/trialClaim.repository";
import {TrialIdentityService} from "@/server/auth/domain/services/trialIdentity.service";
import {
    SignUpEmailAlreadyExistsError,
    SignUpEmailError,
    SignUpProfileProvisionError,
    SignUpTenantProvisionError,
    SignUpWorkSpaceProvisionError,
    TooManyAuthAttemptsError,
    TrialAlreadyUsedError,
} from "@/server/auth/domain/errors/auth.error";

const TRIAL_DAYS = 30;

export class SignupEmailOrchestrator {
    constructor(
        private readonly tenantRepository: ITenantRepository,
        private readonly workSpaceRepository: IWorkSpaceRepository,
        private readonly authRepository: IAuthRepository,
        private readonly profileRepository: IProfileRepository,
        // ต้องผูกกับ top-level prisma ไม่ใช่ tx (Rule I) — ไม่งั้น sign-up ที่ล้มเหลวจะ rollback attempt ทิ้งไปด้วย
        private readonly authAttemptRepository: IAuthAttemptRepository,
        private readonly rateLimitPolicy: AuthRateLimitPolicy,
        // C2 — อ่านอย่างเดียว (claim เขียนตอนยืนยันอีเมล) ดู docs/feature/auth/email-confirmation-and-trial-block.md
        private readonly trialClaimRepository: ITrialClaimRepository,
        private readonly trialIdentity: TrialIdentityService,
    ) {
    }

    async execute(command: SignUpEmailCommand, meta: { ip?: string } = {}): Promise<{ id: string, fullName: string }> {
        // Rule A/B/C/F: เช็ค limit ก่อนทุกอย่าง (รวมถึง findByEmail) เพื่อไม่ให้ endpoint นี้ถูกใช้ probe อีเมล
        const actor = {email: command.email, ip: meta.ip};
        const limits = this.rateLimitPolicy.signUpLimits(actor);
        const counts = await Promise.all(
            limits.map(l => this.authAttemptRepository.count(l.scope, l.key, l.windowMinutes)),
        );
        if (this.rateLimitPolicy.isExceeded(limits, counts)) throw new TooManyAuthAttemptsError();
        await Promise.all(
            this.rateLimitPolicy.signUpAttemptKeys(actor).map(k => this.authAttemptRepository.record(k.scope, k.key)),
        );

        const existProfile = await this.profileRepository.findByEmail(command.email);
        if (existProfile) throw new SignUpEmailAlreadyExistsError();
        // C2 — กล่องจดหมายนี้ (รวม alias) เคยรับ trial แล้ว: ปฏิเสธก่อนสร้างอะไรใน Supabase/DB — sign-up ไม่เขียน claim
        if (await this.trialClaimRepository.exists(this.trialIdentity.hashOf(command.email))) {
            throw new TrialAlreadyUsedError();
        }
        // Signup with supabase
        const user = await this.authRepository.signUpWithEmail(command.email, command.password);
        if (!user) {
            throw new SignUpEmailError();
        }
        // Create Tenant — tenant ใหม่ทุกคนเริ่มที่ Free Trial 30 วันเสมอ
        const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 24 * 60 * 60 * 1000);
        const tenant = await this.tenantRepository.create({
            name: 'Default',
            planId: 'FreeTrial',
            status: 'TRIALING',
            trialEndsAt,
        });
        if (!tenant) {
            await this.authRepository.deleteUser(user.id as string, false);
            throw new SignUpTenantProvisionError();
        }
        // Create WorkSpace
        const workSpace = await this.workSpaceRepository.create({
            name: 'Default',
            description: 'Default',
            tenantId: tenant.id,
        });
        if (!workSpace) {
            await this.authRepository.deleteUser(user.id as string, false);
            throw new SignUpWorkSpaceProvisionError();
        }
        // Create Profile
        const profile = await this.profileRepository.create({
            id: user.id as string,
            email: command.email,
            firstName: command.firstName,
            lastName: command.lastName,
        });
        if (!profile) {
            await this.authRepository.deleteUser(user.id as string, false);
            throw new SignUpProfileProvisionError();
        }
        await this.profileRepository.assignOwner({profileId: profile.id, workspaceId: workSpace.id, tenantId: tenant.id});
        // Rule C: นับ trial ที่สร้างสำเร็จต่อ IP
        await Promise.all(
            this.rateLimitPolicy.signUpSuccessKeys(actor).map(k => this.authAttemptRepository.record(k.scope, k.key)),
        );
        return {id: user.id, fullName: profile.fullName};
    }
}
