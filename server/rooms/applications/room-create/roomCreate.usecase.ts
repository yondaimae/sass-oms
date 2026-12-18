import {RoomCreateOrchestrator} from "@/server/rooms/applications/room-create/roomCreate.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class RoomCreateUseCase {
    constructor(private readonly orchestrator: RoomCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RoomCommand, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: room create', {
                traceId,
                action: 'RoomCreate',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: command,
                input: command,
                result: {id: id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: room create failed', {
                traceId,
                action: 'RoomCreate',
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
            logError(this.logger, 'Room Create failed', {
                traceId,
                action: 'RoomCreate',
                error,
                replay: {input: command, domain: ErrorDomain.ROOMS},
            });
            throw error
        }
    }
}
