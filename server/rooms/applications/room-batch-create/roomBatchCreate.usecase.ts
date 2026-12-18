import {RoomBatchCreateOrchestrator} from "@/server/rooms/applications/room-batch-create/roomBatchCreate.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {RoomBatchCreateCommand} from "@/server/rooms/applications/dto/room.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {ResponseError} from "@/server/share/dto/share.dto";

export class RoomBatchCreateUseCase {
    constructor(private readonly orchestrator: RoomBatchCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RoomBatchCreateCommand, traceId?: string, audit?: AuditContext): Promise<{ count: number } | ResponseError> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: room batch create', {
                traceId,
                action: 'RoomBatchCreate',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: command,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: room batch create failed', {
                traceId,
                action: 'RoomBatchCreate',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Room batch create failed', {
                traceId,
                action: 'RoomBatchCreate',
                error,
                replay: {input: command, domain: ErrorDomain.ROOMS},
            });
            throw error;
        }
    }
}
