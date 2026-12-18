import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {IResponseOnboardingChecklistStatus} from "@/server/billing/applications/dto/onboardingChecklist.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

// orchestrator หรือ cache decorator ของมัน (infrastructure/cache) — use case ไม่รู้ว่ามี cache (phase 6)
export interface OnboardingChecklistReader {
    execute(workSpaceId: string): Promise<IResponseOnboardingChecklistStatus>;
}

export class OnboardingChecklistReadUseCase {
    constructor(private readonly orchestrator: OnboardingChecklistReader, private readonly logger: WinstonLogger) {
    }

    async handle(workSpaceId: string, traceId?: string, audit?: AuditContext): Promise<IResponseOnboardingChecklistStatus | ResponseError> {
        try {
            return await this.orchestrator.execute(workSpaceId);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: onboarding checklist read failed', {
                traceId,
                action: 'OnboardingChecklistRead',
                domain: ErrorDomain.BILLING,
                entityType: 'WorkSpace',
                entityId: workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: workSpaceId,
                result: null,
                error,
            });
            logError(this.logger, 'Onboarding checklist read failed', {
                traceId,
                action: 'OnboardingChecklistRead',
                error,
                replay: {input: workSpaceId, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
