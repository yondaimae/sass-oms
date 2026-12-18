import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    SpecialChargeDeleteOrchestrator
} from "@/server/billing/applications/special-charge-delete/specialChargeDelete.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class SpecialChargeDeleteUseCase {
    constructor(private readonly orchestrator: SpecialChargeDeleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: special charge delete', {
                traceId,
                action: 'SpecialChargeDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'SpecialCharge',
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
            logAuditFail(this.logger, 'Audit log: special charge delete failed', {
                traceId,
                action: 'SpecialChargeDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'SpecialCharge',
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
            logError(this.logger, 'Special charge delete failed', {
                traceId,
                action: 'SpecialChargeDelete',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
