import {StorageDeleteOrchestrator} from "@/server/storage/applications/storage-delete/storageDelete.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {StorageDeleteCommand} from "@/server/storage/applications/dto/storage.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export class StorageDeleteUseCase {
    constructor(
        private readonly orchestrator: StorageDeleteOrchestrator,
        private readonly logger: WinstonLogger,
    ) {}

    async handle(command: StorageDeleteCommand, traceId?: string, audit?: AuditContext) {
        try {
            await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: storage delete', {
                traceId,
                action: 'StorageDelete',
                domain: ErrorDomain.STORAGE,
                entityType: 'Storage',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: {path: command.path, bucket: command.bucket},
                after: null,
                input: command,
                result: null,
            });
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: storage delete failed', {
                traceId,
                action: 'StorageDelete',
                domain: ErrorDomain.STORAGE,
                entityType: 'Storage',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: command,
                result: null,
                error,
            });
            logError(this.logger, 'Storage delete failed', {
                traceId,
                action: 'StorageDelete',
                error,
                replay: {input: command, domain: ErrorDomain.STORAGE},
            });
            throw error;
        }
    }
}
