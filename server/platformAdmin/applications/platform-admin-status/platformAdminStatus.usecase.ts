import {ILogger} from "@/server/logger/domain/repositories/logger.interface";
import {logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {PlatformAdminStatusOrchestrator} from "@/server/platformAdmin/applications/platform-admin-status/platformAdminStatus.orchestrator";

export class PlatformAdminStatusUseCase {
    constructor(
        private readonly orchestrator: PlatformAdminStatusOrchestrator,
        private readonly logger: ILogger,
    ) {
    }

    // รันทุกครั้งที่ผู้ใช้เปิดหน้าแรก — ไม่เขียน audit/log ในกรณีปกติ (log เฉพาะตอน lookup พังจริง)
    public async handle(profileId: string, traceId?: string): Promise<boolean> {
        try {
            return await this.orchestrator.execute(profileId);
        } catch (error: unknown) {
            logError(this.logger, 'Platform admin status lookup failed', {
                traceId,
                action: 'PlatformAdminStatusUseCase.handle',
                error,
                replay: {input: {profileId}, domain: ErrorDomain.PLATFORM_ADMIN},
            });
            throw error;
        }
    }
}
