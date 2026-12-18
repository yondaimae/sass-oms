import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logError, logReadSuccess} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    PlatformPaymentSettingReadOrchestrator,
} from "@/server/platformAdmin/applications/platform-payment-setting-read/platformPaymentSettingRead.orchestrator";

// read — log แค่ว่าตั้งค่าแล้วหรือยัง ห้ามใส่เลขบัญชี/พร้อมเพย์ใน log (docs/feature/launch/phase1-sales-launch.md § 2)
export class PlatformPaymentSettingReadUseCase {
    constructor(
        private readonly orchestrator: PlatformPaymentSettingReadOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute();
            logReadSuccess(this.logger, 'Audit log: platform payment setting read', {
                traceId,
                action: 'PlatformPaymentSettingRead',
                domain: ErrorDomain.PLATFORM_ADMIN,
                entityType: 'PlatformPaymentSetting',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: null,
                result: {configured: result !== null},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: platform payment setting read failed', {
                traceId,
                action: 'PlatformPaymentSettingRead',
                domain: ErrorDomain.PLATFORM_ADMIN,
                entityType: 'PlatformPaymentSetting',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: null,
                error,
            });
            logError(this.logger, 'Platform payment setting read failed', {
                traceId,
                action: 'PlatformPaymentSettingRead',
                error,
                replay: {input: null, domain: ErrorDomain.PLATFORM_ADMIN},
            });
            throw error;
        }
    }
}
