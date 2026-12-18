import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    SpecialChargeUpdateOrchestrator
} from "@/server/billing/applications/special-charge-update/specialChargeUpdate.orchestrator";
import {SpecialChargeCommand} from "@/server/billing/applications/dto/specialCharge.dto";

export class SpecialChargeUpdateUseCase {
    constructor(private readonly orchestrator: SpecialChargeUpdateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: SpecialChargeCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: special charge update', {
                traceId,
                action: 'SpecialChargeUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'SpecialCharge',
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
            logAuditFail(this.logger, 'Audit log: special charge update failed', {
                traceId,
                action: 'SpecialChargeUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'SpecialCharge',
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
            logError(this.logger, 'Special charge update failed', {
                traceId,
                action: 'SpecialChargeUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
