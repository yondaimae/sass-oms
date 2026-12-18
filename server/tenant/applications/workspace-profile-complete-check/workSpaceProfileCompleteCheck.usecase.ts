import {
    WorkSpaceProfileCompleteCheckOrchestrator
} from "@/server/tenant/applications/workspace-profile-complete-check/workSpaceProfileCompleteCheck.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class WorkSpaceProfileCompleteCheckUseCase {
    constructor(
        private readonly orchestrator: WorkSpaceProfileCompleteCheckOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(workSpaceId: string, traceId?: string, audit?: AuditContext): Promise<boolean> {
        try {
            const result = await this.orchestrator.execute(workSpaceId);
            logReadSuccess(this.logger, 'Audit log: workspace profile complete check', {
                traceId,
                action: 'WorkSpaceProfileCompleteCheck',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                entityId: workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: workSpaceId,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: workspace profile complete check failed', {
                traceId,
                action: 'WorkSpaceProfileCompleteCheck',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                entityId: workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: workSpaceId,
                error,
            });
            logError(this.logger, 'WorkSpace profile complete check failed', {
                traceId,
                action: 'WorkSpaceProfileCompleteCheck',
                error,
                replay: {input: workSpaceId, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
