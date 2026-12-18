import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    AdjustmentCreateOrchestrator
} from "@/server/billing/applications/adjustment-create/adjustmentCreate.orchestrator";
import {AdjustmentCommand} from "@/server/billing/applications/dto/adjustment.dto";

export class AdjustmentCreateUseCase {
    constructor(private readonly orchestrator: AdjustmentCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: AdjustmentCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: adjustment create', {
                traceId,
                action: 'AdjustmentCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'Adjustment',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: adjustment create failed', {
                traceId,
                action: 'AdjustmentCreate',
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
            logError(this.logger, 'Adjustment create failed', {
                traceId,
                action: 'AdjustmentCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
