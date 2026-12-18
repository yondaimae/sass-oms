import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    AdjustmentDeleteOrchestrator
} from "@/server/billing/applications/adjustment-delete/adjustmentDelete.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class AdjustmentDeleteUseCase {
    constructor(private readonly orchestrator: AdjustmentDeleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: adjustment delete', {
                traceId,
                action: 'AdjustmentDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'Adjustment',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: {id: result.id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: adjustment delete failed', {
                traceId,
                action: 'AdjustmentDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'Adjustment',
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
            logError(this.logger, 'Adjustment delete failed', {
                traceId,
                action: 'AdjustmentDelete',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
