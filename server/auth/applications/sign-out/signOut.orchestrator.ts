import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {SignOutError} from "@/server/auth/domain/errors/auth.error";

export class SignOutOrchestrator {
    constructor(private readonly authRepository: IAuthRepository) {
    }

    // คืน id ของบัญชีที่ออกจากระบบ (อ่านก่อนถอน session) ให้ audit log — ไม่เช็ค membership/สิทธิ์ใดๆ ดู docs/fix/auth/removed-member-signin.md
    async execute(): Promise<string | null> {
        const user = await this.authRepository.getUser();
        const signedOut = await this.authRepository.signOut();
        if (!signedOut) {
            throw new SignOutError();
        }
        return user?.id ?? null;
    }
}
