import {StorageUploadOrchestrator} from "@/server/storage/applications/storage-upload/storageUpload.orchestrator";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {StorageUploadCommand} from "@/server/storage/applications/dto/storage.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";
import {StorageProps} from "@/server/storage/domain/entities/storage.entity";
import {ResponseError} from "@/server/share/dto/share.dto";
import {ILogger} from "@/server/logger/domain/repositories/logger.interface";

export class StorageUploadUseCase {
    constructor(
        private readonly orchestrator: StorageUploadOrchestrator,
        private readonly logger: ILogger,
    ) {
    }

    async handle(command: StorageUploadCommand, traceId?: string, audit?: AuditContext): Promise<StorageProps | ResponseError> {
        try {
            const result = await this.orchestrator.execute(command);
            logAuditSuccess(this.logger, 'Audit log: storage upload', {
                traceId,
                action: 'StorageUpload',
                domain: ErrorDomain.STORAGE,
                entityType: 'Storage',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: {path: result.path, bucket: result.bucket},
                input: {bucket: command.bucket, folder: command.folder},
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: storage upload failed', {
                traceId,
                action: 'StorageUpload',
                domain: ErrorDomain.STORAGE,
                entityType: 'Storage',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                before: null,
                after: null,
                input: {bucket: command.bucket, folder: command.folder},
                result: null,
                error,
            });
            logError(this.logger, 'Storage upload failed', {
                traceId,
                action: 'StorageUpload',
                error,
                replay: {input: {bucket: command.bucket, folder: command.folder}, domain: ErrorDomain.STORAGE},
            });
            throw error;
        }
    }
}
