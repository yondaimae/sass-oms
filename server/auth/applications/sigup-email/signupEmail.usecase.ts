import {hashEmailForLog} from "@/server/share/libs/crypto/logHash";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {SignupEmailOrchestrator} from "@/server/auth/applications/sigup-email/signupEmail.orchestrator";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {IUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/unit-of-work.factory.interface";
import {ITransactionClient} from "@/server/share/libs/prisma";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {SignUpEmailCommand} from "@/server/auth/applications/dto/signup.dto";

export class SignupEmailUseCase {
    constructor(
        private readonly unitOfWorkFactory: IUnitOfWorkFactory,
        private readonly orchestrationFactory: (tx: ITransactionClient) => SignupEmailOrchestrator,
        private readonly logger: ILogger,
    ) {
    }

    public async handle(command: SignUpEmailCommand, traceId?: string, audit?: AuditContext): Promise<void> {
        // ห้าม PII ใน log — สำเร็จใช้ user id ล้มเหลว (ยังไม่มี id) ใช้ hash ของอีเมล (docs/fix/logger/pii-in-logs.md)
        const emailHash = hashEmailForLog(command.email);
        const unitOfWork = this.unitOfWorkFactory.create();
        try {
            const {id} = await unitOfWork.runInTransaction(async (tx: ITransactionClient) => {
                const orchestrator = this.orchestrationFactory(tx);
                return await orchestrator.execute(command, {ip: audit?.ip});
            });
            logAuditSuccess(this.logger, 'Audit log: signup user', {
                traceId,
                action: 'SIGNUP',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {id: id},
                input: {emailHash},
                result: {id: id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: signup user failed', {
                traceId,
                action: 'SIGNUP',
                domain: ErrorDomain.AUTH,
                entityType: 'User',
                entityId: emailHash,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {emailHash},
                result: {created: false},
                error,
            });
            logError(this.logger, 'SignUp failed', {
                traceId,
                action: 'SignupEmail.handle',
                error,
                replay: {input: {emailHash}, domain: ErrorDomain.AUTH},
            });
            throw error
        }
    }


}
