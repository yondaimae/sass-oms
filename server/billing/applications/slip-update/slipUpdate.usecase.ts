import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {SlipUpdateOrchestrator} from "@/server/billing/applications/slip-update/slipUpdate.orchestrator";
import {SlipUpdateCommand} from "@/server/billing/applications/dto/slip.dto";

export class SlipUpdateUseCase {
    constructor(
        private readonly orchestrator: SlipUpdateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: SlipUpdateCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: slip update', {
                traceId,
                action: 'SlipUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'Slip',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result,
                input: command,
                result: {id: result.id},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: slip update failed', {
                traceId,
                action: 'SlipUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'Slip',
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
            logError(this.logger, 'Slip update failed', {
                traceId,
                action: 'SlipUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            await this.orchestrator.deleteSlip(command);
            throw error;
        }
    }
}
