import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {prisma} from "@/server/share/libs/prisma";
import {AuthAttemptPrismaRepository} from "@/server/auth/infrastructure/prisma/authAttempt.prisma.repository";
import {PasswordResetAttemptPrismaRepository} from "@/server/auth/infrastructure/prisma/passwordResetAttempt.prisma.repository";
import {PasswordResetTokenPrismaRepository} from "@/server/auth/infrastructure/prisma/passwordResetToken.prisma.repository";
import {AuthRetentionRunOrchestrator} from "@/server/auth/applications/auth-retention-run/authRetentionRun.orchestrator";
import {AuthRetentionRunUseCase} from "@/server/auth/applications/auth-retention-run/authRetentionRun.usecase";

// job รายวันลบข้อมูลชั่วคราวของ auth (B6) — ไม่ต้องใช้ Supabase client ต่างจาก authContainer ดู docs/feature/logger/b6-data-retention.md
export const authRetentionContainer = () => {
    const logger = new WinstonLogger();
    const orchestrator = new AuthRetentionRunOrchestrator(
        new AuthAttemptPrismaRepository(prisma),
        new PasswordResetAttemptPrismaRepository(prisma),
        new PasswordResetTokenPrismaRepository(prisma),
    );
    return {authRetentionRunUseCase: new AuthRetentionRunUseCase(orchestrator, logger)};
};
