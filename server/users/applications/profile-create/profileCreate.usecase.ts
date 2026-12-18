import {
    ProfileCreateCommand,
    ProfileCreateOrchestrator,
} from "@/server/users/applications/profile-create/profileCreate.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class ProfileCreateUseCase {
    constructor(
        private readonly orchestrator: ProfileCreateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    // input ที่ลง AuditLog ตัดชื่อออก (ชื่อใน Profile เข้ารหัสไว้ — ห้ามหลุดเป็น plaintext ใน log)
    async handle(command: ProfileCreateCommand, traceId?: string, audit?: AuditContext): Promise<{ id: string; fullName: string } | null> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: profile create', {
                traceId,
                action: 'ProfileCreate',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                entityId: command.id,
                input: {id: command.id},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: profile create failed', {
                traceId,
                action: 'ProfileCreate',
                domain: ErrorDomain.USER,
                entityType: 'Profile',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                entityId: command.id,
                input: {id: command.id},
                error,
            });
            logError(this.logger, 'Profile create failed', {
                traceId,
                action: 'ProfileCreate',
                error,
                replay: {input: {id: command.id}, domain: ErrorDomain.USER},
            });
            throw error;
        }
    }
}
