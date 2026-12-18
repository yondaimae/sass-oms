import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    BillingConfigListOrchestrator
} from "@/server/billing/applications/billing-config/billingConfigList.orchestrator";
import {
    IResponseListBillingConfigWithLock,
    RequestListBillingConfigCommand
} from "@/server/billing/applications/dto/billingConfig.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

export class BillingConfigListUseCase {
    constructor(private readonly orchestrator: BillingConfigListOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: RequestListBillingConfigCommand, traceId?: string, audit?: AuditContext): Promise<IResponseListBillingConfigWithLock | ResponseError> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: billing config list failed', {
                traceId,
                action: 'BillingConfigList',
                domain: ErrorDomain.BILLING,
                entityType: 'BillingConfig',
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
            logError(this.logger, 'Billing config list failed', {
                traceId,
                action: 'BillingConfigList',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
