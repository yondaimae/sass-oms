import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    RoomSubscriptionDeleteOrchestrator
} from "@/server/billing/applications/room-subscription-delete/roomSubscriptionDelete.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class RoomSubscriptionDeleteUseCase {
    constructor(private readonly orchestrator: RoomSubscriptionDeleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: room subscription deleted', {
                traceId,
                action: 'RoomSubscriptionDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'RoomSubscription',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: command,
                input: command,
                result: {id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: room subscription deleted failed', {
                traceId,
                action: 'RoomSubscriptionDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'RoomSubscription',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: undefined,
                error,
            });
            logError(this.logger, 'Room subscription deleted failed', {
                traceId,
                action: 'RoomSubscriptionDelete',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
