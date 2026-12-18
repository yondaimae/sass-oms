import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {AccountCreateError} from "@/server/auth/domain/errors/auth.error";

export interface AccountCreateCommand {
    email: string;
}

export class AccountCreateOrchestrator {
    constructor(private readonly authRepository: IAuthRepository) {
    }

    async execute(command: AccountCreateCommand): Promise<{ id: string }> {
        // บัญชีที่ถูกเชิญสร้างแบบยืนยันอีเมลในตัว (password เป็น throwaway ที่ไม่มีใครรู้ รวมถึง Owner ที่เชิญ) — ผู้ใช้ใหม่ตั้งรหัสผ่าน
        // ผ่านลิงก์เชิญของเรา (AccountInviteEmailOrchestrator) ซึ่งพิสูจน์ว่าเป็นเจ้าของกล่องจดหมายแล้ว — ไม่ใช้ signUp เพราะเมื่อ Supabase
        // "Confirm email" เปิด signUp จะส่งเมล "Confirm signup" แปลกปลอมและ login ไม่ได้จนกว่าจะกดยืนยัน (C1)
        // ดู docs/feature/auth/email-confirmation-and-trial-block.md
        const account = await this.authRepository.createConfirmedUser(command.email);
        if (!account) {
            throw new AccountCreateError();
        }
        return {id: account.id};
    }
}
