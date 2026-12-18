import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    InvoiceMarkPaidOrchestrator
} from "@/server/billing/applications/invoice-mark-paid/invoiceMarkPaid.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";
import {IUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/unit-of-work.factory.interface";
import {ITransactionClient} from "@/server/share/libs/prisma";

export class InvoiceMarkPaidUseCase {
    constructor(
        private readonly unitOfWorkFactory: IUnitOfWorkFactory,
        // markPaid ไม่เปิด $transaction เอง — บิล + event + ปิดรอบ (ห้องสุดท้าย) ไปด้วยกันใน tx นี้
        // docs/fix/billing/confirm-payment-full-amount.md
        private readonly orchestratorFactory: (tx: ITransactionClient) => InvoiceMarkPaidOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.unitOfWorkFactory.create().runInTransaction((tx) =>
                this.orchestratorFactory(tx).execute(command, workSpaceId, actorId));
            logAuditSuccess(this.logger, 'Audit log: invoice mark paid', {
                traceId,
                action: 'InvoiceMarkPaid',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice mark paid failed', {
                traceId,
                action: 'InvoiceMarkPaid',
                domain: ErrorDomain.BILLING,
                entityType: 'Invoice',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Invoice mark paid failed', {
                traceId,
                action: 'InvoiceMarkPaid',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
