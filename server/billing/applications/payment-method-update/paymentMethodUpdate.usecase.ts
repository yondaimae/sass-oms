import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    PaymentMethodUpdateOrchestrator
} from "@/server/billing/applications/payment-method-update/paymentMethodUpdate.orchestrator";
import {PaymentMethodCommand} from "@/server/billing/applications/dto/paymentMethod.dto";
import {PaymentMethodProps} from "@/server/billing/domain/entities/paymentMethod.entity";

export class PaymentMethodUpdateUseCase {
    constructor(
        private readonly orchestrator: PaymentMethodUpdateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: PaymentMethodCommand, traceId?: string, audit?: AuditContext): Promise<PaymentMethodProps> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: payment method update', {
                traceId,
                action: 'PaymentMethodUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'PaymentMethod',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
            return result.toJSON();
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: payment method update failed', {
                traceId,
                action: 'PaymentMethodUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'PaymentMethod',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                error,
            });
            logError(this.logger, 'Payment method update failed', {
                traceId,
                action: 'PaymentMethodUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
