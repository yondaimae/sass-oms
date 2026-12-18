import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    UtilitySettingCreateOrchestrator
} from "@/server/billing/applications/utility-setting-create/utilitySettingCreate.orchestrator";
import {UtilitySettingCommand} from "@/server/billing/applications/dto/utilitySetting.dto";

export class UtilitySettingCreateUseCase {
    constructor(private readonly orchestrator: UtilitySettingCreateOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: UtilitySettingCommand, workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command, workSpaceId, actorId);
            logAuditSuccess(this.logger, 'Audit log: utility setting create', {
                traceId,
                action: 'UtilitySettingCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: command,
                input: command,
                result: {id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: utility setting create failed', {
                traceId,
                action: 'UtilitySettingCreate',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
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
            logError(this.logger, 'Utility setting create failed', {
                traceId,
                action: 'UtilitySettingCreate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
