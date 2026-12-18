import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    PaymentMethodCreateOrchestrator
} from "@/server/billing/applications/payment-method-create/paymentMethodCreate.orchestrator";
import {PaymentMethodCommand} from "@/server/billing/applications/dto/paymentMethod.dto";
import {PaymentMethodProps} from "@/server/billing/domain/entities/paymentMethod.entity";

export class PaymentMethodCreateUseCase {
    constructor(
        private readonly orchestrator: PaymentMethodCreateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: PaymentMethodCommand, traceId?: string, audit?: AuditContext): Promise<PaymentMethodProps> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: payment method create', {
                traceId,
                action: 'PaymentMethodCreate',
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
            logAuditFail(this.logger, 'Audit log: payment method create failed', {
                traceId,
                action: 'PaymentMethodCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'PaymentMethod',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Payment method create failed', {
                traceId,
                action: 'PaymentMethodCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
