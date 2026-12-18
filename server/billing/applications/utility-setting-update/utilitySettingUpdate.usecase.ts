import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {
    UtilitySettingUpdateOrchestrator,
    UtilitySettingUpdateResult,
} from "@/server/billing/applications/utility-setting-update/utilitySettingUpdate.orchestrator";
import {UtilitySettingUpdateCommand} from "@/server/billing/applications/dto/utilitySetting.dto";
import {IUnitOfWorkFactory} from "@/server/share/domain/unitOfWork/unit-of-work.factory.interface";
import {ITransactionClient} from "@/server/share/libs/prisma";

export class UtilitySettingUpdateUseCase {
    constructor(
        private readonly unitOfWorkFactory: IUnitOfWorkFactory,
        // ผูก UtilitySetting / Invoice (billing) และ MeterReading (meter ผ่าน Public Service) กับ tx เดียวกัน —
        // อัตรากับเลขที่คิดราคาใหม่เปลี่ยนพร้อมกันหรือไม่เปลี่ยนเลย (docs/fix/billing/rate-change-flow.md Rule A)
        private readonly orchestratorFactory: (tx: ITransactionClient) => UtilitySettingUpdateOrchestrator,
        private readonly logger: WinstonLogger,
    ) {
    }

    async handle(command: UtilitySettingUpdateCommand, workSpaceId: string, actorId: string, traceId?: string, audit?: AuditContext): Promise<UtilitySettingUpdateResult> {
        try {
            const result = await this.unitOfWorkFactory.create().runInTransaction((tx) =>
                this.orchestratorFactory(tx).execute(command, workSpaceId, actorId));
            logAuditSuccess(this.logger, 'Audit log: utility setting update', {
                traceId,
                action: 'UtilitySettingUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {unitPrice: result.previousUnitPrice},
                after: {
                    unitPrice: command.unitPrice,
                    isActive: command.isActive,
                    effectiveFrom: command.effectiveFrom ?? null,
                    effectiveFromCycle: result.effectiveFromCycle,
                },
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: utility setting update failed', {
                traceId,
                action: 'UtilitySettingUpdate',
                domain: ErrorDomain.BILLING,
                entityType: 'UtilitySetting',
                entityId: command.id,
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: command,
                error,
            });
            logError(this.logger, 'Utility setting update failed', {
                traceId,
                action: 'UtilitySettingUpdate',
                error,
                replay: {input: command, domain: ErrorDomain.BILLING},
            });
            throw error;
        }
    }
}
