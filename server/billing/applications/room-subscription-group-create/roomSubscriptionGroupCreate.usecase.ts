import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    RoomSubscriptionGroupCreateOrchestrator
} from "@/server/billing/applications/room-subscription-group-create/roomSubscriptionGroupCreate.orchestrator";
import {RoomSubscriptionGroupCommand} from "@/server/billing/applications/dto/roomSubscription.dto";

export class RoomSubscriptionGroupCreateUseCase {
    constructor(private readonly orchestrator: RoomSubscriptionGroupCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RoomSubscriptionGroupCommand, traceId?: string, audit?: AuditContext) {
        try {
            const created = await this.orchestrator.execute(command);
            const ids = created.map((entity) => entity.id);
            logAuditSuccess(this.logger, 'Audit log: room subscription group create', {
                traceId,
                action: 'RoomSubscriptionGroupCreate',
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
            logAuditFail(this.logger, 'Audit log: room subscription group create failed', {
                traceId,
                action: 'RoomSubscriptionGroupCreate',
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
            logError(this.logger, 'Room subscription group create failed', {
                traceId,
                action: 'RoomSubscriptionGroupCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
