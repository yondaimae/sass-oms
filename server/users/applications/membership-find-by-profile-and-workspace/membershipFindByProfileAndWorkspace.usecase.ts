import {
    MembershipFindByProfileAndWorkspaceCommand,
    MembershipFindByProfileAndWorkspaceOrchestrator,
} from "@/server/users/applications/membership-find-by-profile-and-workspace/membershipFindByProfileAndWorkspace.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class MembershipFindByProfileAndWorkspaceUseCase {
    constructor(
        private readonly orchestrator: MembershipFindByProfileAndWorkspaceOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: MembershipFindByProfileAndWorkspaceCommand, traceId?: string, audit?: AuditContext): Promise<{ workspaceId: string; roleId: string } | null> {
        // hot path ของ authorization — สำเร็จ log ที่ระดับ debug (ไม่ลง AuditLog) ล้มเหลวยังลง AuditLog
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: membership find by profile and workspace', {
                traceId,
                action: 'MembershipFindByProfileAndWorkspace',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: membership find by profile and workspace failed', {
                traceId,
                action: 'MembershipFindByProfileAndWorkspace',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Membership find by profile and workspace failed', {
                traceId,
                action: 'MembershipFindByProfileAndWorkspace',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
