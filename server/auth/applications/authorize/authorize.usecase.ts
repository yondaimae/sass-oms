import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {AuthorizeOrchestrator} from "@/server/auth/applications/authorize/authorize.orchestrator";

export class AuthorizeUseCase {
    constructor(
        private readonly orchestrator: AuthorizeOrchestrator,
        private readonly logger: ILogger,
    ) {
    }

    public async handle(traceId?: string, requiredPermission?: string, activeWorkspaceId?: string) {
        try {
            return await this.orchestrator.execute(requiredPermission, activeWorkspaceId);
        } catch (error: unknown) {
            logError(this.logger, 'Authorize failed', {
                traceId,
                action: 'AuthorizeUseCase.handle',
                error,
                replay: {input: null, domain: ErrorDomain.AUTH},
            });
            throw error
        }
    }


}
