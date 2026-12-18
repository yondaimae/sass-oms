import {
    StorageCreateSignedUrlOrchestrator
} from "@/server/storage/applications/storage-create-signed-url/storageCreateSignedUrl.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface StorageCreateSignedUrlCommand {
    path: string;
    bucket: string;
    expiresIn: number;
}

export class StorageCreateSignedUrlUseCase {
    constructor(private readonly orchestrator: StorageCreateSignedUrlOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: StorageCreateSignedUrlCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.path, command.bucket, command.expiresIn);
            logAuditSuccess(this.logger, 'Audit log: storage create signed url', {
                traceId,
                action: 'StorageCreateSignedUrl',
                domain: ErrorDomain.STORAGE,
                entityType: 'Storage',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                result,
            });
            return result;
        } catch (error: unknown) {
            logAuditFail(this.logger, 'Audit log: storage create signed url failed', {
                traceId,
                action: 'StorageCreateSignedUrl',
                domain: ErrorDomain.STORAGE,
                entityType: 'Storage',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Storage create signed url failed', {
                traceId,
                action: 'StorageCreateSignedUrl',
                error,
                replay: {input: command, domain: ErrorDomain.STORAGE},
            });
            throw error;
        }
    }
}
