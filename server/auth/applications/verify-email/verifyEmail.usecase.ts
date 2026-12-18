import {AuditContext} from "@/server/logger/auditPayload.dto";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {VerifyEmailCommand} from "@/server/auth/applications/dto/verifyEmail.dto";
import {VerifyEmailOrchestrator} from "@/server/auth/applications/verify-email/verifyEmal.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";
import {fingerprintSecretForLog} from "@/server/share/libs/crypto/logHash";

export class VerifyEmailUseCase {
    constructor(
        private readonly orchestrator: VerifyEmailOrchestrator,
        private readonly logger: ILogger,
    ) {
    }

    public async handle(command: VerifyEmailCommand, traceId?: string, audit?: AuditContext): Promise<boolean | ResponseError> {
        // token ใช้ยืนยันอีเมลแทนเจ้าของได้ — log แค่ fingerprint แบบมี key (ไม่ใช่ token) ดู docs/fix/security/session-cookie-axios-token-log.md
        const tokenRef = fingerprintSecretForLog(command);
        try {
            const id = await this.orchestrator.execute(command)
            logAuditSuccess(this.logger, 'Audit log: Verify Email', {
                traceId,
                action: 'VERIFY_EMAIL',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {id: id,},
                input: {tokenRef},
                result: {id: id},
            });
            return true;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: verify email failed', {
                traceId,
                action: 'VERIFY_EMAIL',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: tokenRef,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {tokenRef},
                result: {created: false},
                error,
            });
            logError(this.logger, 'Verify email failed', {
                traceId,
                action: 'VerifyEmail.handle',
                error,
                replay: {input: {tokenRef}, domain: ErrorDomain.AUTH},
            });
            throw error
        }
    }


}
