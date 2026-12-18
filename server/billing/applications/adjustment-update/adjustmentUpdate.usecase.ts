import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    AdjustmentUpdateOrchestrator
} from "@/server/billing/applications/adjustment-update/adjustmentUpdate.orchestrator";
import {AdjustmentCommand} from "@/server/billing/applications/dto/adjustment.dto";

export class AdjustmentUpdateUseCase {
    constructor(private readonly orchestrator: AdjustmentUpdateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: AdjustmentCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: adjustment update', {
                traceId,
                action: 'AdjustmentUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'Adjustment',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: adjustment update failed', {
                traceId,
                action: 'AdjustmentUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'Adjustment',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Adjustment update failed', {
                traceId,
                action: 'AdjustmentUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
