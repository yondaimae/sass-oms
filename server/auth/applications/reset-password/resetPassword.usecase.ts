import {AuditContext} from "@/server/logger/auditPayload.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ResetPasswordOrchestrator} from "@/server/auth/applications/reset-password/resetPassword.orchestrator";
import {ResetPasswordCommand} from "@/server/auth/applications/dto/resetPassword.dto";

export class ResetPasswordUseCase {
    constructor(
        private readonly orchestrator: ResetPasswordOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    public async handle(command: ResetPasswordCommand, traceId?: string, audit?: AuditContext): Promise<void | ResponseError> {
        // หมายเหตุ: ไม่ log newPassword/confirmPassword/token ลง audit/input ใดๆ ทั้งสิ้น
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: reset password successful', {
                traceId,
                action: 'ResetPassword',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {},
                result: {},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: reset password failed', {
                traceId,
                action: 'ResetPassword',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {},
                result: {created: false},
                error,
            });
            logError(this.logger, 'Reset password failed', {
                traceId,
                action: 'ResetPasswordUseCase.handle',
                error,
                replay: {input: {}, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
