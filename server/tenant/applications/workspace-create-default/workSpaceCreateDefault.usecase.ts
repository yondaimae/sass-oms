import {
    WorkSpaceCreateDefaultCommand,
    WorkSpaceCreateDefaultOrchestrator,
} from "@/server/tenant/applications/workspace-create-default/workSpaceCreateDefault.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class WorkSpaceCreateDefaultUseCase {
    constructor(
        private readonly orchestrator: WorkSpaceCreateDefaultOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: WorkSpaceCreateDefaultCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string } | null> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: work space create default', {
                traceId,
                action: 'WorkSpaceCreateDefault',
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
            logAuditFail(this.logger, 'Audit log: work space create default failed', {
                traceId,
                action: 'WorkSpaceCreateDefault',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Work space create default failed', {
                traceId,
                action: 'WorkSpaceCreateDefault',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
