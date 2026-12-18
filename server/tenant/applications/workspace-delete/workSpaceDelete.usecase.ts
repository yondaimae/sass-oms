import {WorkSpaceDeleteOrchestrator} from "@/server/tenant/applications/workspace-delete/workSpaceDelete.orchestrator";
import {WorkSpaceManageDeleteCommand} from "@/server/tenant/applications/dto/workSpaceManage.dto";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {IUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/unit-of-work.factory.interface";
import {ITransactionClient} from "@/server/share/libs/prisma";

export class WorkSpaceDeleteUseCase {
    // ลบ workspace + cascade membership ใน transaction เดียว (pattern เดียวกับ SignupEmailUseCase)
    constructor(
        private readonly unitOfWorkFactory: IUnitOfWorkFactory,
        private readonly orchestratorFactory: (tx: ITransactionClient) => WorkSpaceDeleteOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: WorkSpaceManageDeleteCommand, traceId?: string, audit?: AuditContext): Promise<void> {
        try {
            await this.unitOfWorkFactory.create().runInTransaction(async (tx: ITransactionClient) =>
                this.orchestratorFactory(tx).execute(command));
            logAuditSuccess(this.logger, 'Audit log: workspace delete', {
                traceId,
                action: 'WorkSpaceDelete',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: workspace delete failed', {
                traceId,
                action: 'WorkSpaceDelete',
                domain: ErrorDomain.WORKSPACE,
                entityType: 'WorkSpace',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Workspace delete failed', {
                traceId,
                action: 'WorkSpaceDelete',
                error,
                replay: {input: command, domain: ErrorDomain.WORKSPACE},
            });
            throw error;
        }
    }
}
