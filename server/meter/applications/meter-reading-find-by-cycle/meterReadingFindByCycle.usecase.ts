import {
    MeterReadingFindByCycleOrchestrator
} from "@/server/meter/applications/meter-reading-find-by-cycle/meterReadingFindByCycle.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface MeterReadingFindByCycleCommand {
    workSpaceId: string;
    roomId: string[];
    cycleMonth: number;
    cycleYear: number;
}

export class MeterReadingFindByCycleUseCase {
    constructor(private readonly orchestrator: MeterReadingFindByCycleOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: MeterReadingFindByCycleCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.workSpaceId, command.roomId, command.cycleMonth, command.cycleYear);
            logReadSuccess(this.logger, 'Audit log: meter reading find by cycle', {
                traceId,
                action: 'MeterReadingFindByCycle',
                domain: ErrorDomain.METER,
                entityType: 'MeterRecord',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: meter reading find by cycle failed', {
                traceId,
                action: 'MeterReadingFindByCycle',
                domain: ErrorDomain.METER,
                entityType: 'MeterRecord',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Meter reading find by cycle failed', {
                traceId,
                action: 'MeterReadingFindByCycle',
                error,
                replay: {input: command, domain: ErrorDomain.METER},
            });
            throw error;
        }
    }
}
