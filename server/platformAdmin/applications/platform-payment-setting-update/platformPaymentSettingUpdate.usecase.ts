import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    PlatformPaymentSettingUpdateOrchestrator,
} from "@/server/platformAdmin/applications/platform-payment-setting-update/platformPaymentSettingUpdate.orchestrator";
import {PlatformPaymentSettingUpdateCommand} from "@/server/platformAdmin/applications/dto/platformPaymentSetting.dto";

// mutation → AuditLog แต่ **log แค่ชื่อ field ที่เปลี่ยน** ห้าม log เลขบัญชี/พร้อมเพย์ (Rule D,
// docs/feature/launch/phase1-sales-launch.md § 2) — input ของ log จึงไม่ใช่ command
export class PlatformPaymentSettingUpdateUseCase {
    constructor(
        private readonly orchestrator: PlatformPaymentSettingUpdateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: PlatformPaymentSettingUpdateCommand, traceId?: string, audit?: AuditContext) {
        const input = {actorId: command.actorId};
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: platform payment setting update', {
                traceId,
                action: 'PlatformPaymentSettingUpdate',
                domain: ErrorDomain.PLATFORM_ADMIN,
                entityType: 'PlatformPaymentSetting',
                entityId: 'default',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {changedFields: result.changedFields},
                input,
                result: {changedFields: result.changedFields},
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: platform payment setting update failed', {
                traceId,
                action: 'PlatformPaymentSettingUpdate',
                domain: ErrorDomain.PLATFORM_ADMIN,
                entityType: 'PlatformPaymentSetting',
                entityId: 'default',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input,
                result: null,
                error,
            });
            logError(this.logger, 'Platform payment setting update failed', {
                traceId,
                action: 'PlatformPaymentSettingUpdate',
                error,
                replay: {input, domain: ErrorDomain.PLATFORM_ADMIN},
            });
            throw error;
        }
    }
}
