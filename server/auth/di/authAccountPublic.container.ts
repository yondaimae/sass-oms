import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {supabaseAdmin} from "@/server/share/libs/supabase/admin";
import {createIsolatedSupabaseClient} from "@/server/share/libs/supabase/isolated";
import {AuthSupabaseRepository} from "@/server/auth/infrastructure/repositories/auth.supabase.repository";
import {AccountCreateOrchestrator} from "@/server/auth/applications/account-create/accountCreate.orchestrator";
import {AccountCreateUseCase} from "@/server/auth/applications/account-create/accountCreate.usecase";
import {AccountDeleteOrchestrator} from "@/server/auth/applications/account-delete/accountDelete.orchestrator";
import {AccountDeleteUseCase} from "@/server/auth/applications/account-delete/accountDelete.usecase";
import {AccountInviteEmailOrchestrator} from "@/server/auth/applications/account-invite-email/accountInviteEmail.orchestrator";
import {AccountInviteEmailUseCase} from "@/server/auth/applications/account-invite-email/accountInviteEmail.usecase";
import {PasswordResetTokenPrismaRepository} from "@/server/auth/infrastructure/prisma/passwordResetToken.prisma.repository";
import {PasswordResetTokenService} from "@/server/auth/domain/services/passwordResetToken.service";
import {EmailService} from "@/server/share/email/domain/services/email.service";
import {NodemailerRepository} from "@/server/share/email/infrastructure/repository/nodemailer.repository";
import {envDto} from "@/server/share/dto/env.dto";
import {AuthAccountPublicService} from "@/server/auth/infrastructure/services/authAccountPublic.service";

export const authAccountPublicService = () => {
    const logger = new WinstonLogger();
    // ทุก method ที่ Public Service นี้ expose (createAccount/deleteAccount) เรียกแค่ signUpWithEmail/
    // deleteUser ของ AuthSupabaseRepository ซึ่งใช้ supabaseAdmin ล้วนๆ (ไม่แตะ supabaseServer เลย) — ส่ง
    // supabaseAdmin เข้าไปทั้ง 2 พารามิเตอร์จึงปลอดภัย ไม่ต้องพึ่ง per-request Supabase client
    const authRepository = new AuthSupabaseRepository(supabaseAdmin, supabaseAdmin, createIsolatedSupabaseClient);

    const accountCreateUseCase = new AccountCreateUseCase(new AccountCreateOrchestrator(authRepository), logger);
    const accountDeleteUseCase = new AccountDeleteUseCase(new AccountDeleteOrchestrator(authRepository), logger);

    const emailService = new EmailService(envDto.EMAIL_ORG, envDto.EMAIL_USER, envDto.NEXT_PUBLIC_BASE_URL);
    const emailRepository = new NodemailerRepository();
    const passwordResetTokenRepository = new PasswordResetTokenPrismaRepository(prisma);
    const passwordResetTokenService = new PasswordResetTokenService();
    const accountInviteEmailUseCase = new AccountInviteEmailUseCase(
        new AccountInviteEmailOrchestrator(passwordResetTokenRepository, emailService, emailRepository, passwordResetTokenService),
        logger,
    );

    return new AuthAccountPublicService(accountCreateUseCase, accountDeleteUseCase, accountInviteEmailUseCase);
};
