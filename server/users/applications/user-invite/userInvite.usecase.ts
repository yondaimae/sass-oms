import {UserInviteOrchestrator} from "@/server/users/applications/user-invite/userInvite.orchestrator";
import {UserInviteCommand} from "@/server/users/applications/dto/userManagement.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class UserInviteUseCase {
    constructor(
        private readonly orchestrator: UserInviteOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: UserInviteCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string; existing: boolean }> {
        // ห้าม PII ใน log (CLAUDE.md) — ไม่ log อีเมล/ชื่อ เก็บแค่ role/workspace (ดู docs/feature/users/add-existing-member-to-workspace.md)
        const input = {roleId: command.roleId, workSpaceId: command.workSpaceId};
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: user invite', {
                traceId,
                action: 'UserInvite',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {id: result.id, roleId: command.roleId, existing: result.existing},
                input,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: user invite failed', {
                traceId,
                action: 'UserInvite',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input,
                error,
            });
            logError(this.logger, 'User invite failed', {
                traceId,
                action: 'UserInviteUseCase.handle',
                error,
                replay: {input, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
