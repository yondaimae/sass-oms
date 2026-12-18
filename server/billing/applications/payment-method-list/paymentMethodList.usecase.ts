import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    PaymentMethodListOrchestrator
} from "@/server/billing/applications/payment-method-list/paymentMethodList.orchestrator";
import {
    IResponseListPaymentMethod,
    RequestListPaymentMethodCommand
} from "@/server/billing/applications/dto/paymentMethod.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class PaymentMethodListUseCase {
    constructor(
        private readonly orchestrator: PaymentMethodListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: RequestListPaymentMethodCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListPaymentMethod | ResponseError> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: payment method list', {
                traceId,
                action: 'PaymentMethodList',
                domain: ErrorDomain.BILLING,
                entityType: 'PaymentMethod',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: {total: result.total},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: payment method list failed', {
                traceId,
                action: 'PaymentMethodList',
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
            logError(this.logger, 'Payment method list failed', {
                traceId,
                action: 'PaymentMethodList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
