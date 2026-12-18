import {WorkSpaceListOrchestrator, WorkSpaceListQuery} from "@/server/tenant/applications/workspace-list/workSpaceList.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export type WorkSpaceListCommand = WorkSpaceListQuery;

export class WorkSpaceListUseCase {
    constructor(
        private readonly orchestrator: WorkSpaceListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: WorkSpaceListCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: workspace list', {
                traceId,
                action: 'WorkSpaceList',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: workspace list failed', {
                traceId,
                action: 'WorkSpaceList',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Workspace list failed', {
                traceId,
                action: 'WorkSpaceList',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
