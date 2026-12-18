import {
    MembershipFindFirstCommand,
    MembershipFindFirstOrchestrator,
} from "@/server/users/applications/membership-find-first/membershipFindFirst.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class MembershipFindFirstUseCase {
    constructor(
        private readonly orchestrator: MembershipFindFirstOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: MembershipFindFirstCommand, traceId?: string, audit?: AuditContext): Promise<{ workspaceId: string; roleId: string } | null> {
        // hot path ของ authorization — สำเร็จ log ที่ระดับ debug (ไม่ลง AuditLog) ล้มเหลวยังลง AuditLog
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: membership find first', {
                traceId,
                action: 'MembershipFindFirst',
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
            logAuditFail(this.logger, 'Audit log: membership find first failed', {
                traceId,
                action: 'MembershipFindFirst',
                domain: ErrorDomain.USER,
                entityType: 'Membership',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Membership find first failed', {
                traceId,
                action: 'MembershipFindFirst',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
