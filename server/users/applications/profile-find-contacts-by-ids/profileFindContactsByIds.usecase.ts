import {ProfileFindContactsByIdsOrchestrator} from "@/server/users/applications/profile-find-contacts-by-ids/profileFindContactsByIds.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface ProfileFindContactsByIdsCommand {
    ids: string[];
}

export class ProfileFindContactsByIdsUseCase {
    constructor(private readonly orchestrator: ProfileFindContactsByIdsOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: ProfileFindContactsByIdsCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.ids);
            logReadSuccess(this.logger, 'Audit log: profile find contacts by ids', {
                traceId,
                action: 'ProfileFindContactsByIds',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {count: command.ids.length},
                // ไม่ log ชื่อ/อีเมล (PII) — เก็บแค่จำนวน
                result: {count: result.length},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: profile find contacts by ids failed', {
                traceId,
                action: 'ProfileFindContactsByIds',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: {count: command.ids.length},
                error,
            });
            logError(this.logger, 'Profile find contacts by ids failed', {
                traceId,
                action: 'ProfileFindContactsByIds',
                error,
                replay: {input: {count: command.ids.length}, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
