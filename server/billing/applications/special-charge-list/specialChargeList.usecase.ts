import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    SpecialChargeListOrchestrator
} from "@/server/billing/applications/special-charge-list/specialChargeList.orchestrator";
import {
    IResponseListSpecialChargeWithLock,
    RequestListSpecialChargeCommand
} from "@/server/billing/applications/dto/specialCharge.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class SpecialChargeListUseCase {
    constructor(private readonly orchestrator: SpecialChargeListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListSpecialChargeCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListSpecialChargeWithLock | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: special charge list failed', {
                traceId,
                action: 'SpecialChargeList',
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
            logError(this.logger, 'Special charge list failed', {
                traceId,
                action: 'SpecialChargeList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
