import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    PaymentMethodDeleteOrchestrator
} from "@/server/billing/applications/payment-method-delete/paymentMethodDelete.orchestrator";
import {PaymentMethodProps} from "@/server/billing/domain/entities/paymentMethod.entity";

export class PaymentMethodDeleteUseCase {
    constructor(
        private readonly orchestrator: PaymentMethodDeleteOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(id: string, workSpaceId: string, traceId?: string, audit?: AuditContext): Promise<PaymentMethodProps> {
        try {
            const result = await this.orchestrator.execute(id, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: payment method delete', {
                traceId,
                action: 'PaymentMethodDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'PaymentMethod',
                entityId: id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: result.toJSON(),
                after: null,
                input: id,
                result: {id: result.id},
            });
            return result.toJSON();
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: payment method delete failed', {
                traceId,
                action: 'PaymentMethodDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'PaymentMethod',
                entityId: id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: id,
                result: id,
                error,
            });
            logError(this.logger, 'Payment method delete failed', {
                traceId,
                action: 'PaymentMethodDelete',
                error,
                replay: {input: id, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
