import {
    TenantTrialEndCommand,
    TenantTrialEndOrchestrator,
} from "@/server/tenant/applications/tenant-trial-end/tenantTrialEnd.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

// mutation (C2 — จบ trial เพราะ alias ของกล่องจดหมายเดียวกันยืนยันไปก่อน) ดู docs/feature/auth/email-confirmation-and-trial-block.md
export class TenantTrialEndUseCase {
    constructor(
        private readonly orchestrator: TenantTrialEndOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: TenantTrialEndCommand, traceId?: string, audit?: AuditContext): Promise<{ ended: boolean }> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: tenant trial ended', {
                traceId,
                action: 'TenantTrialEnd',
                domain: ErrorDomain.TENANT,
                entityType: 'WorkSpaces',
                entityId: command.workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant trial end failed', {
                traceId,
                action: 'TenantTrialEnd',
                domain: ErrorDomain.TENANT,
                entityType: 'WorkSpaces',
                entityId: command.workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Tenant trial end failed', {
                traceId,
                action: 'TenantTrialEnd',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
