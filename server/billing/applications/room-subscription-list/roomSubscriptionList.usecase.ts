import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    IResponseListRoomSubscriptionWithLock,
    RequestListRoomSubscriptionCommand
} from "@/server/billing/applications/dto/roomSubscription.dto";
import {
    RoomSubscriptionListOrchestrator
} from "@/server/billing/applications/room-subscription-list/roomSubscriptionList.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

export class RoomSubscriptionListUseCase {
    constructor(private readonly orchestrator: RoomSubscriptionListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListRoomSubscriptionCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListRoomSubscriptionWithLock | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: room subscription list failed', {
                traceId,
                action: 'RoomSubscriptionList',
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
            logError(this.logger, 'Room subscription list failed', {
                traceId,
                action: 'RoomSubscriptionList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
