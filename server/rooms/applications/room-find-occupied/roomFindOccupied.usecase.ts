import {RoomFindOccupiedOrchestrator} from "@/server/rooms/applications/room-find-occupied/roomFindOccupied.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface RoomFindOccupiedCommand {
    ids: string[];
    workSpaceId: string;
}

export class RoomFindOccupiedUseCase {
    constructor(private readonly orchestrator: RoomFindOccupiedOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RoomFindOccupiedCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.ids, command.workSpaceId);
            logReadSuccess(this.logger, 'Audit log: room find occupied', {
                traceId,
                action: 'RoomFindOccupied',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: room find occupied failed', {
                traceId,
                action: 'RoomFindOccupied',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Room find occupied failed', {
                traceId,
                action: 'RoomFindOccupied',
                error,
                replay: {input: command, domain: ErrorDomain.ROOMS},
            });
            throw error;
        }
    }
}
