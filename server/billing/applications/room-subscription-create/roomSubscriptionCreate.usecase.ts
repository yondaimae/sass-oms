import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    RoomSubscriptionCreateOrchestrator
} from "@/server/billing/applications/room-subscription-create/roomSubscriptionCreate.orchestrator";
import {RoomSubscriptionCommand} from "@/server/billing/applications/dto/roomSubscription.dto";

export class RoomSubscriptionCreateUseCase {
    constructor(private readonly orchestrator: RoomSubscriptionCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RoomSubscriptionCommand, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: room subscription create', {
                traceId,
                action: 'RoomSubscriptionCreate',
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
            logAuditFail(this.logger, 'Audit log: room subscription create failed', {
                traceId,
                action: 'RoomSubscriptionCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'RoomSubscription',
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
            logError(this.logger, 'Room subscription create failed', {
                traceId,
                action: 'RoomSubscriptionCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
