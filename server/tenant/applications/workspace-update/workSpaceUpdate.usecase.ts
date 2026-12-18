import {WorkSpaceUpdateOrchestrator} from "@/server/tenant/applications/workspace-update/workSpaceUpdate.orchestrator";
import {WorkSpaceManageUpdateCommand} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class WorkSpaceUpdateUseCase {
    constructor(
        private readonly orchestrator: WorkSpaceUpdateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: WorkSpaceManageUpdateCommand, traceId?: string, audit?: AuditContext): Promise<void> {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: workspace update', {
                traceId,
                action: 'WorkSpaceUpdate',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: workspace update failed', {
                traceId,
                action: 'WorkSpaceUpdate',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Workspace update failed', {
                traceId,
                action: 'WorkSpaceUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
