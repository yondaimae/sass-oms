import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    WorkSpaceProfileReadOrchestrator
} from "@/server/tenant/applications/workspace-profile-read/workSpaceProfileRead.orchestrator";
import {IResponseWorkSpaceProfile, WorkSpaceIdCommand} from "@/server/tenant/applications/dto/workSpace.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class WorkSpaceProfileReadUseCase {
    constructor(private readonly orchestrator: WorkSpaceProfileReadOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: WorkSpaceIdCommand, traceId?: string, audit?: AuditContext): Promise<IResponseWorkSpaceProfile | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: workspace profile read failed', {
                traceId,
                action: 'WorkSpaceProfileRead',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'WorkSpace profile read failed', {
                traceId,
                action: 'WorkSpaceProfileRead',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
