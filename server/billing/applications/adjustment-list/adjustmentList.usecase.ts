import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    AdjustmentListOrchestrator
} from "@/server/billing/applications/adjustment-list/adjustmentList.orchestrator";
import {IResponseListAdjustmentWithLock, RequestListAdjustmentCommand} from "@/server/billing/applications/dto/adjustment.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class AdjustmentListUseCase {
    constructor(private readonly orchestrator: AdjustmentListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListAdjustmentCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListAdjustmentWithLock | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: adjustment list failed', {
                traceId,
                action: 'AdjustmentList',
                domain: ErrorDomain.BILLING,
                entityType: 'Adjustment',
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
            logError(this.logger, 'Adjustment list failed', {
                traceId,
                action: 'AdjustmentList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
