import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    WorkSpaceTourCompleteOrchestrator
} from "@/server/tenant/applications/workspace-tour-complete/workSpaceTourComplete.orchestrator";
import {WorkSpaceIdCommand} from "@/server/tenant/applications/dto/workSpace.dto";

export class WorkSpaceTourCompleteUseCase {
    constructor(private readonly orchestrator: WorkSpaceTourCompleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: WorkSpaceIdCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: workspace tour complete', {
                traceId,
                action: 'WorkSpaceTourComplete',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: workspace tour complete failed', {
                traceId,
                action: 'WorkSpaceTourComplete',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'WorkSpace tour complete failed', {
                traceId,
                action: 'WorkSpaceTourComplete',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
