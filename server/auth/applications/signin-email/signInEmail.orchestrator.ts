import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {IAuthAttemptRepository} from "@/server/auth/domain/repositories/authAttempt.repository";
import {AuthRateLimitPolicy} from "@/server/auth/domain/services/authRateLimit.service";
import {SignInEmailCommand} from "@/server/auth/applications/dto/signIn.dto";
import {IMemberShipRepository} from "@/server/auth/domain/contracts/memberShip.repository";
import {NoWorkspaceMembershipError, TooManyAuthAttemptsError, UnauthorizedError} from "@/server/auth/domain/errors/auth.error";

export class SignInEmailOrchestrator {
    constructor(
        private readonly authRepository: IAuthRepository,
        private readonly authAttemptRepository: IAuthAttemptRepository,
        private readonly rateLimitPolicy: AuthRateLimitPolicy,
        private readonly memberShipRepository: Pick<IMemberShipRepository, 'findFirst'>,
    ) {
    }

    async execute(command: SignInEmailCommand, meta: { ip?: string } = {}): Promise<void> {
        const actor = {email: command.email, ip: meta.ip};
        const limits = this.rateLimitPolicy.signInLimits(actor);

        // Rule F: เช็คก่อนแตะ Supabase และไม่ record อะไรถ้าโดนบล็อก (ไม่ให้ช่วงล็อกยืดออกเรื่อยๆ)
        const counts = await Promise.all(
            limits.map(l => this.authAttemptRepository.count(l.scope, l.key, l.windowMinutes)),
        );
        if (this.rateLimitPolicy.isExceeded(limits, counts)) throw new TooManyAuthAttemptsError();

        const user = await this.authRepository.signInByEmail(command.email, command.password);
        if (!user) {
            // Rule H: นับเฉพาะกรณี Supabase ตอบว่า credential ผิด (error อื่นๆ ถูก throw ออกไปก่อนถึงตรงนี้)
            await Promise.all(limits.map(l => this.authAttemptRepository.record(l.scope, l.key)));
            throw new UnauthorizedError();
        }

        // Rule G: ล้างเฉพาะ counter ของคู่ (email+IP) — best-effort เพราะ login สำเร็จไปแล้ว ไม่ควรล้มเหลวเพราะ
        // การล้าง counter พัง (counter จะหมดอายุเองตาม window)
        const {scope, key} = this.rateLimitPolicy.signInClearKey(actor);
        await this.authAttemptRepository.clear(scope, key).catch(() => undefined);

        // ถูกลบออกจากทุกหอพักแล้ว (Profile.id = auth user id) — ถอน session ที่เพิ่งได้ ไม่ให้เข้า dashboard ที่ authorize ไม่ผ่าน
        // signOut เป็น best-effort: ถ้าพัง layout ของ dashboard ส่งไป /no-workspace ให้อีกชั้น ดู docs/fix/auth/removed-member-signin.md
        const membership = await this.memberShipRepository.findFirst(user.id);
        if (!membership) {
            await this.authRepository.signOut().catch(() => false);
            throw new NoWorkspaceMembershipError();
        }
    }
}
