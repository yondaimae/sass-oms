import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {SlipListOrchestrator} from "@/server/billing/applications/slip-list/slipList.orchestrator";
import {IResponseListSlip, RequestListSlipCommand} from "@/server/billing/applications/dto/slip.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class SlipListUseCase {
    constructor(
        private readonly orchestrator: SlipListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: RequestListSlipCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListSlip | ResponseError> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: slip list', {
                traceId,
                action: 'SlipList',
                domain: ErrorDomain.BILLING,
                entityType: 'Slip',
                entityId: command.filter?.invoiceId,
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
            logAuditFail(this.logger, 'Audit log: slip list failed', {
                traceId,
                action: 'SlipList',
                domain: ErrorDomain.BILLING,
                entityType: 'Slip',
                entityId: command.filter?.invoiceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Slip list failed', {
                traceId,
                action: 'SlipList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
