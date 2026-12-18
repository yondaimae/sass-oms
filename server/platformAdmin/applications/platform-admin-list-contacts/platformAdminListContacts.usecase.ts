import {
    PlatformAdminListContactsOrchestrator,
} from "@/server/platformAdmin/applications/platform-admin-list-contacts/platformAdminListContacts.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class PlatformAdminListContactsUseCase {
    constructor(
        private readonly orchestrator: PlatformAdminListContactsOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute();
            logReadSuccess(this.logger, 'Audit log: platform admin list contacts', {
                traceId,
                action: 'PlatformAdminListContacts',
                domain: ErrorDomain.PLATFORM_ADMIN,
                entityType: 'PlatformAdmin',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                // ไม่ log ชื่อ/อีเมลผู้ติดต่อ (PII) — เก็บแค่จำนวน
                result: {count: result.length},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: platform admin list contacts failed', {
                traceId,
                action: 'PlatformAdminListContacts',
                domain: ErrorDomain.PLATFORM_ADMIN,
                entityType: 'PlatformAdmin',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                error,
            });
            logError(this.logger, 'Platform admin list contacts failed', {
                traceId,
                action: 'PlatformAdminListContacts',
                error,
                replay: {input: null, domain: ErrorDomain.PLATFORM_ADMIN},
            });
            throw error;
        }
    }
}
