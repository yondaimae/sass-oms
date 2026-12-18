import {MenuListCommand, MenuListOrchestrator} from "@/server/tenant/applications/menu-list/menuList.orchestrator";
import {MenuTreeNode} from "@/server/tenant/domain/services/menuAccess.service";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class MenuListUseCase {
    constructor(
        private readonly orchestrator: MenuListOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: MenuListCommand, traceId?: string, audit?: AuditContext): Promise<MenuTreeNode[]> {
        try {
            return await this.orchestrator.execute(command);
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: menu list failed', {
                traceId,
                action: 'MenuList',
                domain: ErrorDomain.TENANT,
                entityType: 'Menu',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Menu list failed', {
                traceId,
                action: 'MenuList',
                error,
                replay: {input: command, domain: ErrorDomain.TENANT},
            });
            throw error;
        }
    }
}
