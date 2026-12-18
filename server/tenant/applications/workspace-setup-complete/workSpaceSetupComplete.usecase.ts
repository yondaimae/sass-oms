import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    WorkSpaceSetupCompleteOrchestrator
} from "@/server/tenant/applications/workspace-setup-complete/workSpaceSetupComplete.orchestrator";
import {WorkSpaceIdCommand} from "@/server/tenant/applications/dto/workSpace.dto";

export class WorkSpaceSetupCompleteUseCase {
    constructor(private readonly orchestrator: WorkSpaceSetupCompleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: WorkSpaceIdCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: workspace setup complete', {
                traceId,
                action: 'WorkSpaceSetupComplete',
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
            logAuditFail(this.logger, 'Audit log: workspace setup complete failed', {
                traceId,
                action: 'WorkSpaceSetupComplete',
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
            logError(this.logger, 'WorkSpace setup complete failed', {
                traceId,
                action: 'WorkSpaceSetupComplete',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
