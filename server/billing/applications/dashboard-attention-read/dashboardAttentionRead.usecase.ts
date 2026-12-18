import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    DashboardAttentionReadOrchestrator
} from "@/server/billing/applications/dashboard-attention-read/dashboardAttentionRead.orchestrator";
import {IResponseAttentionItem} from "@/server/billing/applications/dto/dashboardAttention.dto";
import {ResponseError} from "@/server/share/dto/share.dto";

// read ที่เรียกทุกครั้งที่เปิดหน้า dashboard — log เฉพาะตอน fail แบบเดียวกับ OnboardingChecklistReadUseCase
export class DashboardAttentionReadUseCase {
    constructor(private readonly orchestrator: DashboardAttentionReadOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(workSpaceId: string, traceId?: string, audit?: AuditContext): Promise<IResponseAttentionItem[] | ResponseError> {
        try {
            return await this.orchestrator.execute(workSpaceId);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: dashboard attention read failed', {
                traceId,
                action: 'DashboardAttentionRead',
                domain: ErrorDomain.BILLING,
                entityType: 'WorkSpace',
                entityId: workSpaceId,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: workSpaceId,
                result: null,
                error,
            });
            logError(this.logger, 'Dashboard attention read failed', {
                traceId,
                action: 'DashboardAttentionRead',
                error,
                replay: {input: workSpaceId, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
