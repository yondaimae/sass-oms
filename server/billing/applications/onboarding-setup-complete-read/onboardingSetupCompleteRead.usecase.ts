import {
    OnboardingSetupCompleteReadOrchestrator,
} from "@/server/billing/applications/onboarding-setup-complete-read/onboardingSetupCompleteRead.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// BR-40 (read) — read สำเร็จ → debug ไม่ลง AuditLog, ล้มเหลว → AuditLog เสมอ
export class OnboardingSetupCompleteReadUseCase {
    constructor(
        private readonly orchestrator: OnboardingSetupCompleteReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: onboarding setup complete read', {
                traceId,
                action: 'OnboardingSetupCompleteRead',
                domain: ErrorDomain.BILLING,
                entityType: 'OnboardingChecklist',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: onboarding setup complete read failed', {
                traceId,
                action: 'OnboardingSetupCompleteRead',
                domain: ErrorDomain.BILLING,
                entityType: 'OnboardingChecklist',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Onboarding setup complete read failed', {
                traceId,
                action: 'OnboardingSetupCompleteRead',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
