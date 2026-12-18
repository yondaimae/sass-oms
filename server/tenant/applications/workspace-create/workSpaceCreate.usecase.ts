import {WorkSpaceCreateOrchestrator} from "@/server/tenant/applications/workspace-create/workSpaceCreate.orchestrator";
import {WorkSpaceManageCreateCommand} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class WorkSpaceCreateUseCase {
    constructor(
        private readonly orchestrator: WorkSpaceCreateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: WorkSpaceManageCreateCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: workspace create', {
                traceId,
                action: 'WorkSpaceCreate',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                after: result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: workspace create failed', {
                traceId,
                action: 'WorkSpaceCreate',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Workspace create failed', {
                traceId,
                action: 'WorkSpaceCreate',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
