import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {RoomListOrchestrator} from "@/server/rooms/applications/room-list/roomList.orchestrator";
import {IResponseListRoom, RequestListRoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class RoomListUseCase {
    constructor(private readonly orchestrator: RoomListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListRoomCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListRoom | ResponseError> {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: room list', {
                traceId,
                action: 'RoomList',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: command,
                input: command,
                result: result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: room list failed', {
                traceId,
                action: 'RoomList',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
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
            logError(this.logger, 'RoomList failed', {
                traceId,
                action: 'RoomList',
                error,
                replay: {input: command, domain: ErrorDomain.ROOMS},
            });
            throw error
        }
    }
}
