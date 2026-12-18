import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    IResponseListUtilitySetting,
    RequestListUtilitySettingCommand
} from "@/server/billing/applications/dto/utilitySetting.dto";
import {
    UtilitySettingListOrchestrator
} from "@/server/billing/applications/utility-setting-list/utilitySettingList.orchestrator";
import {ResponseError} from "@/server/share/dto/share.dto";

export class UtilitySettingListUseCase {
    constructor(private readonly orchestrator: UtilitySettingListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListUtilitySettingCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListUtilitySetting | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: utility setting list failed', {
                traceId,
                action: 'UtilitySettingList',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
                entityId: undefined,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: undefined,
                error,
            });
            logError(this.logger, 'Utility setting list failed', {
                traceId,
                action: 'UtilitySettingList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
