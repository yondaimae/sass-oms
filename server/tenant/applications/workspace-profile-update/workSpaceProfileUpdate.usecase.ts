import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    WorkSpaceProfileUpdateOrchestrator
} from "@/server/tenant/applications/workspace-profile-update/workSpaceProfileUpdate.orchestrator";
import {WorkSpaceProfileUpdateCommand} from "@/server/tenant/applications/dto/workSpace.dto";

export class WorkSpaceProfileUpdateUseCase {
    constructor(private readonly orchestrator: WorkSpaceProfileUpdateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: WorkSpaceProfileUpdateCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: workspace profile update', {
                traceId,
                action: 'WorkSpaceProfileUpdate',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                entityId: command.workSpaceId,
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
            logAuditFail(this.logger, 'Audit log: workspace profile update failed', {
                traceId,
                action: 'WorkSpaceProfileUpdate',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                entityId: command.workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'WorkSpace profile update failed', {
                traceId,
                action: 'WorkSpaceProfileUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
