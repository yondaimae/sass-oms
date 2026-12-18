import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {InvoiceItemReviseOrchestrator} from "@/server/billing/applications/invoice-item-revise/invoiceItemRevise.orchestrator";
import {InvoiceItemReviseCommand} from "@/server/billing/applications/dto/invoiceItemRevise.dto";
import {InvoiceEntity, InvoiceProps} from "@/server/billing/domain/entities/invoice.entity";
import {IUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/unit-of-work.factory.interface";
import {ITransactionClient} from "@/server/share/libs/prisma";
import {IBillingCycleRepository} from "@/server/billing/domain/repositories/billingCycle.repository";

// ค่าเก่าของบิลก่อนแก้ (BR-56) — เฉพาะรายการที่ active: ชื่อหมวด/ยอด/id ไม่มี PII ดู docs/fix/meter/meter-reading-correction.md Rule E
const invoiceAuditSnapshot = (invoice: InvoiceEntity) => ({
    invoiceId: invoice.id,
    grandTotal: invoice.grandTotal,
    items: (invoice.items ?? [])
        .filter((item) => item.isActive)
        .map((item) => ({id: item.id, name: item.name, category: item.category, amount: item.amount, sourceId: item.sourceId ?? null})),
});

export class InvoiceItemReviseUseCase {
    constructor(
        private readonly unitOfWorkFactory: IUnitOfWorkFactory,
        private readonly orchestratorFactory: (tx: ITransactionClient) => InvoiceItemReviseOrchestrator,
        private readonly logger: WinstonLogger,
        // bound กับ prisma เฉยๆ ไม่ใช่ tx — เรียก**ก่อน**เปิด transaction เสมอ (ไม่ใช่ repository ตัวเดียวกับที่
        // ผูกกับ tx ใน orchestratorFactory) ดู docs/fix/billing/generation-and-revise-integrity.md Fix 3
        private readonly billingCycleRepository: IBillingCycleRepository,
    ) {
    }

    async handle(command: InvoiceItemReviseCommand, workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext): Promise<InvoiceProps> {
        const unitOfWork = this.unitOfWorkFactory.create();
        try {
            const hasCreateOp = command.items.some((item) => item.op === 'create');
            const cycleInfo = hasCreateOp
                ? await this.billingCycleRepository.findCycleInfoByInvoiceId(command.invoiceId, workSpaceId)
                : null;

            // ผูก InvoicePrismaRepository และ MeterRecordPrismaRepository (คนละ domain) กับ tx เดียวกัน
            // ที่นี่ ทำให้ MeterReading write + InvoiceItem/Invoice/BillingCycle write เป็น $transaction
            // เดียวกันจริงๆ — ดู docs/feature/billing/plan-adjust-invoice.md หัวข้อ "Unit of Work"
            let before: ReturnType<typeof invoiceAuditSnapshot> | null = null;
            const result = await unitOfWork.runInTransaction(async (tx) => {
                const orchestrator = this.orchestratorFactory(tx);
                return orchestrator.execute(command, workSpaceId, actorId, cycleInfo, (invoice) => {
                    before = invoiceAuditSnapshot(invoice);
                });
            });
            logAuditSuccess(this.logger, 'Audit log: invoice item revise', {
                traceId,
                action: 'InvoiceItemRevise',
                domain: ErrorDomain.BILLING,
                entityType: 'InvoiceItem',
                entityId: command.invoiceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before,
                after: result.toJSON(),
                input: command,
                result: {invoiceId: result.id, grandTotal: result.grandTotal},
            });
            return result.toJSON();
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: invoice item revise failed', {
                traceId,
                action: 'InvoiceItemRevise',
                domain: ErrorDomain.BILLING,
                entityType: 'InvoiceItem',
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
            logError(this.logger, 'Invoice item revise failed', {
                traceId,
                action: 'InvoiceItemRevise',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
