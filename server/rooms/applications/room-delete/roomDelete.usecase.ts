import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {RoomDeleteOrchestrator} from "@/server/rooms/applications/room-delete/roomDelete.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class RoomDeleteUseCase {
    constructor(private readonly orchestrator: RoomDeleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: room delete', {
                traceId,
                action: 'RoomDelete',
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
            logAuditFail(this.logger, 'Audit log: room delete failed', {
                traceId,
                action: 'RoomDelete',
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
            logError(this.logger, 'Room Delete failed', {
                traceId,
                action: 'RoomDelete',
                error,
                replay: {input: command, domain: ErrorDomain.ROOMS},
            });
            throw error
        }
    }
}
