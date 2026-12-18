import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {SlipCreateOrchestrator} from "@/server/billing/applications/slip-create/slipCreate.orchestrator";
import {SlipCreateCommand} from "@/server/billing/applications/dto/slip.dto";
import {SlipProps} from "@/server/billing/domain/entities/slip.entity";

export class SlipCreateUseCase {
    constructor(
        private readonly orchestrator: SlipCreateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {}

    async handle(command: SlipCreateCommand, traceId?: string, audit?: AuditContext): Promise<SlipProps> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: slip create', {
                traceId,
                action: 'SlipCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'Slip',
                entityId: result.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: result.toJSON(),
                input: command,
                result: {id: result.id},
            });
            return result.toJSON();
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: slip create failed', {
                traceId,
                action: 'SlipCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'Slip',
                entityId: command.invoiceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Slip create failed', {
                traceId,
                action: 'SlipCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
