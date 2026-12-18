import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    RoomSubscriptionGroupUpdateOrchestrator
} from "@/server/billing/applications/room-subscription-group-update/roomSubscriptionGroupUpdate.orchestrator";
import {RoomSubscriptionGroupUpdateCommand} from "@/server/billing/applications/dto/roomSubscription.dto";

export class RoomSubscriptionGroupUpdateUseCase {
    constructor(private readonly orchestrator: RoomSubscriptionGroupUpdateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RoomSubscriptionGroupUpdateCommand, traceId?: string, audit?: AuditContext) {
        try {
            const updated = await this.orchestrator.execute(command);
            const ids = updated.map((entity) => entity.id);
            logAuditSuccess(this.logger, 'Audit log: room subscription group update', {
                traceId,
                action: 'RoomSubscriptionGroupUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'RoomSubscription',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: command,
                input: command,
                result: {ids},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: room subscription group update failed', {
                traceId,
                action: 'RoomSubscriptionGroupUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'RoomSubscription',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                error,
            });
            logError(this.logger, 'Room subscription group update failed', {
                traceId,
                action: 'RoomSubscriptionGroupUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
