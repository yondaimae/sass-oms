import {
    UtilitySettingFindForCycleCommand,
    UtilitySettingFindForCycleOrchestrator
} from "@/server/billing/applications/utility-setting-find-for-cycle/utilitySettingFindForCycle.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logReadSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class UtilitySettingFindForCycleUseCase {
    constructor(private readonly orchestrator: UtilitySettingFindForCycleOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: UtilitySettingFindForCycleCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command);
            logReadSuccess(this.logger, 'Audit log: utility setting find by type', {
                traceId,
                action: 'UtilitySettingFindForCycle',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: utility setting find by type failed', {
                traceId,
                action: 'UtilitySettingFindForCycle',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Utility setting find by type failed', {
                traceId,
                action: 'UtilitySettingFindForCycle',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
