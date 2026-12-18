import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    UtilitySettingDeleteOrchestrator
} from "@/server/billing/applications/utility-setting-delete/utilitySettingDelete.orchestrator";
import {DeleteIdCommand} from "@/server/share/dto/share.dto";

export class UtilitySettingDeleteUseCase {
    constructor(private readonly orchestrator: UtilitySettingDeleteOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: DeleteIdCommand, workSpaceId: string, traceId?: string, audit?: AuditContext) {
        try {
            const id = await this.orchestrator.execute(command, workSpaceId);
            logAuditSuccess(this.logger, 'Audit log: utility setting delete', {
                traceId,
                action: 'UtilitySettingDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: {id},
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: utility setting delete failed', {
                traceId,
                action: 'UtilitySettingDelete',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
                entityId: command,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Utility setting delete failed', {
                traceId,
                action: 'UtilitySettingDelete',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
