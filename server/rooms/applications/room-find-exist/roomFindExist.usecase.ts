import {RoomFindExistOrchestrator} from "@/server/rooms/applications/room-find-exist/roomFindExist.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface RoomFindExistCommand {
    ids: string[];
    workSpaceId: string;
}

export class RoomFindExistUseCase {
    constructor(private readonly orchestrator: RoomFindExistOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RoomFindExistCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.ids, command.workSpaceId);
            logReadSuccess(this.logger, 'Audit log: room find exist', {
                traceId,
                action: 'RoomFindExist',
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
            logAuditFail(this.logger, 'Audit log: room find exist failed', {
                traceId,
                action: 'RoomFindExist',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Room find exist failed', {
                traceId,
                action: 'RoomFindExist',
                error,
                replay: {input: command, domain: ErrorDomain.ROOMS},
            });
            throw error;
        }
    }
}
