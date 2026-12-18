import {AuditContext} from "@/server/logger/auditPayload.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {ResponseError} from "@/server/share/dto/share.dto";
import {PasswordChangeOrchestrator} from "@/server/auth/applications/password-change/passwordChange.orchestrator";
import {PasswordChangeCommand} from "@/server/auth/applications/dto/passwordChange.dto";

export class PasswordChangeUseCase {
    constructor(
        private readonly orchestrator: PasswordChangeOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    public async handle(command: PasswordChangeCommand & { email: string }, traceId?: string, audit?: AuditContext): Promise<void | ResponseError> {
        // หมายเหตุ: ไม่ log currentPassword/newPassword/confirmPassword ลง audit/input ใดๆ ทั้งสิ้น
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: password change successful', {
                traceId,
                action: 'PasswordChange',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: audit?.actorId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {changed: true},
                input: {actorId: audit?.actorId},
                result: {changed: true},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: password change failed', {
                traceId,
                action: 'PasswordChange',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: audit?.actorId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {actorId: audit?.actorId},
                result: {created: false},
                error,
            });
            logError(this.logger, 'Password change failed', {
                traceId,
                action: 'PasswordChangeUseCase.handle',
                error,
                replay: {input: {actorId: audit?.actorId}, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
