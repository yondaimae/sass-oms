import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {SlipDeleteOrchestrator} from "@/server/billing/applications/slip-delete/slipDelete.orchestrator";
import {SlipProps} from "@/server/billing/domain/entities/slip.entity";

export class SlipDeleteUseCase {
    constructor(
        private readonly orchestrator: SlipDeleteOrchestrator,
        private readonly logger: WinstonLogger,
    ) {}

    async handle(id: string, workSpaceId: string, traceId?: string, audit?: AuditContext): Promise<SlipProps> {
        try {
            const result = await this.orchestrator.execute(id, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: slip delete', {
                traceId,
                action: 'SlipDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'Slip',
                entityId: id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: result.toJSON(),
                after: null,
                input: id,
                result: {id: result.id},
            });
            return result.toJSON();
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: slip delete failed', {
                traceId,
                action: 'SlipDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'Slip',
                entityId: id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: id,
                result: id,
                error,
            });
            logError(this.logger, 'Slip delete failed', {
                traceId,
                action: 'SlipDelete',
                error,
                replay: {input: id, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
