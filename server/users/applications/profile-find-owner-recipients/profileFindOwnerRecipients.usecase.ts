import {ProfileFindOwnerRecipientsOrchestrator} from "@/server/users/applications/profile-find-owner-recipients/profileFindOwnerRecipients.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface ProfileFindOwnerRecipientsCommand {
    tenantId: string;
}

export class ProfileFindOwnerRecipientsUseCase {
    constructor(private readonly orchestrator: ProfileFindOwnerRecipientsOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: ProfileFindOwnerRecipientsCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.tenantId);
            logReadSuccess(this.logger, 'Audit log: profile find owner recipients', {
                traceId,
                action: 'ProfileFindOwnerRecipients',
                domain: ErrorDomain.USER,
                entityType: 'Tenant',
                entityId: command.tenantId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                // ไม่ log ชื่อ/อีเมล (PII) — เก็บแค่จำนวน
                result: {count: result.length},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: profile find owner recipients failed', {
                traceId,
                action: 'ProfileFindOwnerRecipients',
                domain: ErrorDomain.USER,
                entityType: 'Tenant',
                entityId: command.tenantId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Profile find owner recipients failed', {
                traceId,
                action: 'ProfileFindOwnerRecipients',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
