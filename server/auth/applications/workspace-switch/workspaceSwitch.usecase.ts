import {
    WorkspaceSwitchCommand,
    WorkspaceSwitchOrchestrator,
} from "@/server/auth/applications/workspace-switch/workspaceSwitch.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class WorkspaceSwitchUseCase {
    constructor(
        private readonly orchestrator: WorkspaceSwitchOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: WorkspaceSwitchCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: workspace switch', {
                traceId,
                action: 'WorkspaceSwitch',
                domain: ErrorDomain.AUTH,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: workspace switch failed', {
                traceId,
                action: 'WorkspaceSwitch',
                domain: ErrorDomain.AUTH,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Workspace switch failed', {
                traceId,
                action: 'WorkspaceSwitch',
                error,
                replay: {input: command, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
