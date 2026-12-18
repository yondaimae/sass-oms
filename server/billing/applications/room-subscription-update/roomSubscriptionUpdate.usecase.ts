import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {RoomSubscriptionCommand} from "@/server/billing/applications/dto/roomSubscription.dto";
import {
    RoomSubscriptionUpdateOrchestrator
} from "@/server/billing/applications/room-subscription-update/roomSubscriptionUpdate.orchestrator";

export class RoomSubscriptionUpdateUseCase {
    constructor(private readonly orchestrator: RoomSubscriptionUpdateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RoomSubscriptionCommand, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: room subscription update', {
                traceId,
                action: 'RoomSubscriptionUpdate',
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
            logAuditFail(this.logger, 'Audit log: room subscription update failed', {
                traceId,
                action: 'RoomSubscriptionUpdate',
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
            logError(this.logger, 'Room subscription update failed', {
                traceId,
                action: 'RoomSubscriptionUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
