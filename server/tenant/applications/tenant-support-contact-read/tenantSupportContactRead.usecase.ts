import {TenantSupportContactReadOrchestrator} from "@/server/tenant/applications/tenant-support-contact-read/tenantSupportContactRead.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class TenantSupportContactReadUseCase {
    constructor(
        private readonly orchestrator: TenantSupportContactReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute();
            logReadSuccess(this.logger, 'Audit log: tenant support contact read', {
                traceId,
                action: 'TenantSupportContactRead',
                domain: ErrorDomain.TENANT,
                entityType: 'PlatformPaymentSetting',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: null,
                result: {hasLineOa: result.lineOaUrl !== null},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: tenant support contact read failed', {
                traceId,
                action: 'TenantSupportContactRead',
                domain: ErrorDomain.TENANT,
                entityType: 'PlatformPaymentSetting',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: null,
                error,
            });
            logError(this.logger, 'Tenant support contact read failed', {
                traceId,
                action: 'TenantSupportContactRead',
                error,
                replay: {input: null, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
