import {
    TenantSummaryReadOrchestrator,
} from "@/server/tenant/applications/tenant-summary-read/tenantSummaryRead.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantSummaryReadUseCase {
    constructor(
        private readonly orchestrator: TenantSummaryReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(workSpaceId);
            logReadSuccess(this.logger, 'Audit log: tenant summary read', {
                traceId,
                action: 'TenantSummaryRead',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {workSpaceId},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant summary read failed', {
                traceId,
                action: 'TenantSummaryRead',
                domain: ErrorDomain.TENANT,
                entityType: 'Tenant',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {workSpaceId},
                error,
            });
            logError(this.logger, 'Tenant summary read failed', {
                traceId,
                action: 'TenantSummaryRead',
                error,
                replay: {input: {workSpaceId}, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
