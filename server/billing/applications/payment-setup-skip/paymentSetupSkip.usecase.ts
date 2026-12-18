import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {PaymentSetupSkipOrchestrator} from "@/server/billing/applications/payment-setup-skip/paymentSetupSkip.orchestrator";
import {PaymentSetupSkipCommand} from "@/server/billing/applications/dto/paymentMethod.dto";

export class PaymentSetupSkipUseCase {
    constructor(private readonly orchestrator: PaymentSetupSkipOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: PaymentSetupSkipCommand, traceId?: string, audit?: AuditContext) {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: payment setup skipped', {
                traceId,
                action: 'PaymentSetupSkip',
                domain: ErrorDomain.BILLING,
                entityType: 'PaymentSetupSetting',
                entityId: command.workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {skipped: true},
                input: command,
                result: {skipped: true},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: payment setup skip failed', {
                traceId,
                action: 'PaymentSetupSkip',
                domain: ErrorDomain.BILLING,
                entityType: 'PaymentSetupSetting',
                entityId: command.workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Payment setup skip failed', {
                traceId,
                action: 'PaymentSetupSkip',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error
        }
    }
}
