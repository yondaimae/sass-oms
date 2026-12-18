import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    SpecialChargeCreateOrchestrator
} from "@/server/billing/applications/special-charge-create/specialChargeCreate.orchestrator";
import {SpecialChargeCommand} from "@/server/billing/applications/dto/specialCharge.dto";

export class SpecialChargeCreateUseCase {
    constructor(private readonly orchestrator: SpecialChargeCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: SpecialChargeCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: special charge create', {
                traceId,
                action: 'SpecialChargeCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'SpecialCharge',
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
            logAuditFail(this.logger, 'Audit log: special charge create failed', {
                traceId,
                action: 'SpecialChargeCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'SpecialCharge',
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
            logError(this.logger, 'Special charge create failed', {
                traceId,
                action: 'SpecialChargeCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
