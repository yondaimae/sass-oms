import {RoomExistAnyOrchestrator} from "@/server/rooms/applications/room-exist-any/roomExistAny.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class RoomExistAnyUseCase {
    constructor(private readonly orchestrator: RoomExistAnyOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(workSpaceId: string, traceId?: string, audit?: AuditContext): Promise<boolean> {
        try {
            const result = await this.orchestrator.execute(workSpaceId);
            logReadSuccess(this.logger, 'Audit log: room exist any', {
                traceId,
                action: 'RoomExistAny',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: workSpaceId,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: room exist any failed', {
                traceId,
                action: 'RoomExistAny',
                domain: ErrorDomain.ROOMS,
                entityType: 'Room',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: workSpaceId,
                error,
            });
            logError(this.logger, 'Room exist any failed', {
                traceId,
                action: 'RoomExistAny',
                error,
                replay: {input: workSpaceId, domain: ErrorDomain.ROOMS},
            });
            throw error;
        }
    }
}
