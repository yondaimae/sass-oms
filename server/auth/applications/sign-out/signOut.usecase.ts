import {AuditContext} from "@/server/logger/auditPayload.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {SignOutOrchestrator} from "@/server/auth/applications/sign-out/signOut.orchestrator";

export class SignOutUseCase {
    constructor(
        private readonly orchestrator: SignOutOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    public async handle(traceId?: string, audit?: AuditContext): Promise<void> {
        try {
            // platform admin ส่ง actorId มาเอง, signOutAction ไม่มี (ไม่ authorize) — ใช้ id ที่ orchestrator อ่านจาก session
            const signedOutId = await this.orchestrator.execute();
            const actorId = audit?.actorId ?? signedOutId ?? undefined;
            logAuditSuccess(this.logger, 'Audit log: sign out successful', {
                traceId,
                action: 'SignOut',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: actorId,
                actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: null,
                result: null,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: sign out failed', {
                traceId,
                action: 'SignOut',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: audit?.actorId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: null,
                result: null,
                error,
            });
            logError(this.logger, 'Sign out failed', {
                traceId,
                action: 'SignOutUseCase.handle',
                error,
                replay: {input: null, domain: ErrorDomain.AUTH},
            });
            throw error;
        }
    }
}
