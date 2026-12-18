import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {PrismaUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/prisma-unit-of-work.factory";
import {ITransactionClient, prisma} from "@/server/share/libs/prisma";
import {AuthSupabaseRepository} from "@/server/auth/infrastructure/repositories/auth.supabase.repository";
import {SignupEmailOrchestrator} from "@/server/auth/applications/sigup-email/signupEmail.orchestrator";
import {SignupEmailUseCase} from "@/server/auth/applications/sigup-email/signupEmail.usecase";
import {tenantProvisionPublicService} from "@/server/tenant/di/tenantProvisionPublic.container";
import {profilePublicService} from "@/server/users/di/profilePublic.container";
import {workSpacePublicService} from "@/server/tenant/di/workSpacePublic.container";
import {VerifyEmailUseCase} from "@/server/auth/applications/verify-email/verifyEmail.usecase";
import {VerifyEmailOrchestrator} from "@/server/auth/applications/verify-email/verifyEmal.orchestrator";
import {SignInEmailUseCase} from "@/server/auth/applications/signin-email/signInEmail.usecase";
import {SignInEmailOrchestrator} from "@/server/auth/applications/signin-email/signInEmail.orchestrator";
import {PasswordChangeUseCase} from "@/server/auth/applications/password-change/passwordChange.usecase";
import {PasswordChangeOrchestrator} from "@/server/auth/applications/password-change/passwordChange.orchestrator";
import {SignOutUseCase} from "@/server/auth/applications/sign-out/signOut.usecase";
import {SignOutOrchestrator} from "@/server/auth/applications/sign-out/signOut.orchestrator";
import {supabaseAdmin} from "@/server/share/libs/supabase/admin";
import {createIsolatedSupabaseClient} from "@/server/share/libs/supabase/isolated";
import {SupabaseClient} from "@supabase/supabase-js";
import {ForgotPasswordUseCase} from "@/server/auth/applications/forgot-password/forgotPassword.usecase";
import {VerificationEmailResendOrchestrator} from "@/server/auth/applications/verification-email-resend/verificationEmailResend.orchestrator";
import {VerificationEmailResendUseCase} from "@/server/auth/applications/verification-email-resend/verificationEmailResend.usecase";
import {ForgotPasswordOrchestrator} from "@/server/auth/applications/forgot-password/forgotPassword.orchestrator";
import {ResetPasswordUseCase} from "@/server/auth/applications/reset-password/resetPassword.usecase";
import {ResetPasswordOrchestrator} from "@/server/auth/applications/reset-password/resetPassword.orchestrator";
import {
    PasswordResetAttemptPrismaRepository
} from "@/server/auth/infrastructure/prisma/passwordResetAttempt.prisma.repository";
import {
    PasswordResetTokenPrismaRepository
} from "@/server/auth/infrastructure/prisma/passwordResetToken.prisma.repository";
import {PasswordResetTokenService} from "@/server/auth/domain/services/passwordResetToken.service";
import {EmailService} from "@/server/share/email/domain/services/email.service";
import {NodemailerRepository} from "@/server/share/email/infrastructure/repository/nodemailer.repository";
import {envDto} from "@/server/share/dto/env.dto";
import {AuthAttemptPrismaRepository} from "@/server/auth/infrastructure/prisma/authAttempt.prisma.repository";
import {AuthRateLimitPolicy} from "@/server/auth/domain/services/authRateLimit.service";
import {TrialClaimPrismaRepository} from "@/server/auth/infrastructure/prisma/trialClaim.prisma.repository";
import {TrialIdentityService} from "@/server/auth/domain/services/trialIdentity.service";
import {deriveKeyFromPiiKey} from "@/server/share/libs/crypto/derivedKey";
import {membershipAccessPublicService} from "@/server/users/di/membershipAccessPublic.container";
import {tenantExpiryPublicService} from "@/server/tenant/di/tenantExpiryPublic.container";

export const authContainer = (supabaseServer: SupabaseClient) => {
    // Infrastructure Layer
    const logger = new WinstonLogger();
    const unitOfWorkFactory = new PrismaUnitOfWorkFactory(prisma);
    const authRepository = new AuthSupabaseRepository(supabaseServer, supabaseAdmin, createIsolatedSupabaseClient);
    // ผูกกับ top-level prisma เสมอ (ไม่ใช่ tx) — attempt ต้อง commit แยก ไม่ rollback ตาม sign-up ที่ล้มเหลว
    const authAttemptRepository = new AuthAttemptPrismaRepository(prisma);
    const authRateLimitPolicy = new AuthRateLimitPolicy();
    // C2 — สิทธิ์ trial ต่อกล่องจดหมาย: claim ผูก top-level prisma (sign-up อ่านอย่างเดียว, verify ไม่มี tx ครอบ)
    // ดู docs/feature/auth/email-confirmation-and-trial-block.md
    const trialClaimRepository = new TrialClaimPrismaRepository(prisma);
    const trialIdentity = new TrialIdentityService(deriveKeyFromPiiKey('trial-claim:v1'));
    // Application Layer Transaction — Public Service ของ tenant/workSpaces/users ผูก tx ของ signup ให้ provisioning ทั้งหมด
    // atomic (ดู docs/fix/architecture/auth-cross-domain-public-services.md)
    const transactionFactory = (tx: ITransactionClient) => {
        const txtTenantRepository = tenantProvisionPublicService(tx);
        const txtWorkSpacesRepository = workSpacePublicService(tx);
        const txtProfileRepository = profilePublicService(tx);
        return {txtTenantRepository, txtWorkSpacesRepository, txtProfileRepository}
    }
    // Application Layer
    const signUpOrchestratorFactory = (tx: ITransactionClient): SignupEmailOrchestrator => {
        const {
            txtTenantRepository,
            txtWorkSpacesRepository,
            txtProfileRepository
        } = transactionFactory(tx);
        return new SignupEmailOrchestrator(
            txtTenantRepository, txtWorkSpacesRepository, authRepository, txtProfileRepository,
            authAttemptRepository, authRateLimitPolicy, trialClaimRepository, trialIdentity,
        )
    }
    const signupEmailUseCase = new SignupEmailUseCase(unitOfWorkFactory, signUpOrchestratorFactory, logger);
    const verifyEmailOrchestrator = new VerifyEmailOrchestrator(
        authRepository, trialClaimRepository, trialIdentity, membershipAccessPublicService(), tenantExpiryPublicService(),
    )
    const verifyEmailUseCase = new VerifyEmailUseCase(verifyEmailOrchestrator, logger);
    const signInEmailOrchestrator = new SignInEmailOrchestrator(
        // ไม่เหลือหอพัก = ปฏิเสธ sign-in ดู docs/fix/auth/removed-member-signin.md
        authRepository, authAttemptRepository, authRateLimitPolicy, membershipAccessPublicService(),
    )
    const signInEmailUseCase = new SignInEmailUseCase(signInEmailOrchestrator, logger);
    const passwordChangeOrchestrator = new PasswordChangeOrchestrator(authRepository, authAttemptRepository, authRateLimitPolicy)
    const passwordChangeUseCase = new PasswordChangeUseCase(passwordChangeOrchestrator, logger);
    const signOutOrchestrator = new SignOutOrchestrator(authRepository)
    const signOutUseCase = new SignOutUseCase(signOutOrchestrator, logger);

    const emailService = new EmailService(envDto.EMAIL_ORG, envDto.EMAIL_USER, envDto.NEXT_PUBLIC_BASE_URL);
    const emailRepository = new NodemailerRepository();
    const passwordResetAttemptRepository = new PasswordResetAttemptPrismaRepository(prisma);
    const passwordResetTokenRepository = new PasswordResetTokenPrismaRepository(prisma);
    const passwordResetTokenService = new PasswordResetTokenService();
    const forgotPasswordOrchestrator = new ForgotPasswordOrchestrator(
        authRepository, emailService, emailRepository,
        passwordResetAttemptRepository, passwordResetTokenRepository, passwordResetTokenService,
    );
    const forgotPasswordUseCase = new ForgotPasswordUseCase(forgotPasswordOrchestrator, logger);
    const resetPasswordOrchestrator = new ResetPasswordOrchestrator(
        authRepository, passwordResetTokenRepository, passwordResetTokenService,
    )
    const resetPasswordUseCase = new ResetPasswordUseCase(resetPasswordOrchestrator, logger);
    // C1 — ส่งอีเมลยืนยันการสมัครซ้ำ (attempt ผูก top-level prisma เหมือน sign-in/sign-up)
    const verificationEmailResendUseCase = new VerificationEmailResendUseCase(
        new VerificationEmailResendOrchestrator(authRepository, authAttemptRepository, authRateLimitPolicy), logger,
    );
    // Return
    return {
        signupEmailUseCase,
        verifyEmailUseCase,
        signInEmailUseCase,
        passwordChangeUseCase,
        signOutUseCase,
        forgotPasswordUseCase,
        resetPasswordUseCase,
        verificationEmailResendUseCase,
    }
};
