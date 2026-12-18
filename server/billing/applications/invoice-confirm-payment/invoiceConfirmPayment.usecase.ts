import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {IUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/unit-of-work.factory.interface";
import {ITransactionClient} from "@/server/share/libs/prisma";
import {SlipCreateCommand} from "@/server/billing/applications/dto/slip.dto";
import {
    InvoiceConfirmPaymentOrchestrator,
    InvoiceConfirmPaymentResult,
} from "@/server/billing/applications/invoice-confirm-payment/invoiceConfirmPayment.orchestrator";

export class InvoiceConfirmPaymentUseCase {
    constructor(
        private readonly unitOfWorkFactory: IUnitOfWorkFactory,
        // บิล (PAID + event + ปิดรอบ) และสลิปผูกกับ tx เดียวกัน — ล้มตรงไหน = ไม่มีอะไรถูกบันทึก
        // docs/fix/billing/confirm-payment-full-amount.md Rule B
        private readonly orchestratorFactory: (tx: ITransactionClient) => InvoiceConfirmPaymentOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: SlipCreateCommand, actorId: string, traceId?: string, audit?: AuditContext): Promise<InvoiceConfirmPaymentResult> {
        try {
            const result = await this.unitOfWorkFactory.create().runInTransaction((tx) =>
                this.orchestratorFactory(tx).execute(command, actorId));
            logAuditSuccess(this.logger, 'Audit log: invoice confirm payment', {
                traceId,
                action: 'InvoiceConfirmPayment',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                entityId: command.invoiceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {status: 'PUBLISHED'},
                after: {status: 'PAID', slipId: result.slipId, amount: result.amount},
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice confirm payment failed', {
                traceId,
                action: 'InvoiceConfirmPayment',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                entityId: command.invoiceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Invoice confirm payment failed', {
                traceId,
                action: 'InvoiceConfirmPayment',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
