import {ProfileFindRecipientOrchestrator} from "@/server/users/applications/profile-find-recipient/profileFindRecipient.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface ProfileFindRecipientCommand {
    profileId: string;
}

export class ProfileFindRecipientUseCase {
    constructor(private readonly orchestrator: ProfileFindRecipientOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: ProfileFindRecipientCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.profileId);
            logReadSuccess(this.logger, 'Audit log: profile find recipient', {
                traceId,
                action: 'ProfileFindRecipient',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                entityId: command.profileId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                // ไม่ log ชื่อ/อีเมล (PII) — เก็บแค่ว่าเจอหรือไม่
                result: {found: result !== null},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: profile find recipient failed', {
                traceId,
                action: 'ProfileFindRecipient',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                entityId: command.profileId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Profile find recipient failed', {
                traceId,
                action: 'ProfileFindRecipient',
                error,
                replay: {input: command, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
