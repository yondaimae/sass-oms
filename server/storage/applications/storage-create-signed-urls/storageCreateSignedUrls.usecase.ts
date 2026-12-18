import {
    StorageCreateSignedUrlsOrchestrator
} from "@/server/storage/applications/storage-create-signed-urls/storageCreateSignedUrls.orchestrator";
import {WinstonLogger} from "@/server/logger/infrastructure/winston/winston.logger";
import {AuditContext} from "@/server/logger/auditPayload.dto";
import {logAuditFail, logAuditSuccess, logError} from "@/server/logger/logging.helper";
import {ErrorDomain} from "@/server/logger/errorDomain";

export interface StorageCreateSignedUrlsCommand {
    paths: string[];
    bucket: string;
    expiresIn: number;
}

export class StorageCreateSignedUrlsUseCase {
    constructor(private readonly orchestrator: StorageCreateSignedUrlsOrchestrator, private readonly logger: WinstonLogger) {
    }

    async handle(command: StorageCreateSignedUrlsCommand, traceId?: string, audit?: AuditContext) {
        try {
            const result = await this.orchestrator.execute(command.paths, command.bucket, command.expiresIn);
            logAuditSuccess(this.logger, 'Audit log: storage create signed urls', {
                traceId,
                action: 'StorageCreateSignedUrls',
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
            logAuditFail(this.logger, 'Audit log: storage create signed urls failed', {
                traceId,
                action: 'StorageCreateSignedUrls',
                domain: ErrorDomain.STORAGE,
                entityType: 'Storage',
                actorId: audit?.actorId,
                ip: audit?.ip,
                userAgent: audit?.userAgent,
                input: command,
                error,
            });
            logError(this.logger, 'Storage create signed urls failed', {
                traceId,
                action: 'StorageCreateSignedUrls',
                error,
                replay: {input: command, domain: ErrorDomain.STORAGE},
            });
            throw error;
        }
    }
}
