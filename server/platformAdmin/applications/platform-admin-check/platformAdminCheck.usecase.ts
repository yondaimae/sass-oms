import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {PlatformAdminCheckOrchestrator} from "@/server/platformAdmin/applications/platform-admin-check/platformAdminCheck.orchestrator";

export class PlatformAdminCheckUseCase {
    constructor(
        private readonly orchestrator: PlatformAdminCheckOrchestrator,
        private readonly logger: ILogger,
    ) {
    }

    // เหมือน AuthorizeUseCase: log เฉพาะกรณี fail (ผ่านทุก request ของ admin ไม่ต้อง audit ทุกครั้ง)
    public async handle(profileId: string, traceId?: string): Promise<void> {
        try {
            await this.orchestrator.execute(profileId);
        } catch (error: unknown) {
            logError(this.logger, 'Platform admin check failed', {
                traceId,
                action: 'PlatformAdminCheckUseCase.handle',
                error,
                replay: {input: {profileId}, domain: ErrorDomain.PLATFORM_ADMIN},
            });
            throw error;
        }
    }
}
