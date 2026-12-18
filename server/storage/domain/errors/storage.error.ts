import {DomainError} from "@/server/share/domain/errors/domain.error";

export class StorageUploadError extends DomainError {
    readonly code = 'error.storage.upload';

    constructor() {
        super('error.storage.upload', 500);
    }
}

export class StorageDeleteError extends DomainError {
    readonly code = 'error.storage.delete';

    constructor() {
        super('error.storage.delete', 500);
    }
}

export class StorageAccessDeniedError extends DomainError {
    readonly code = 'error.storage.accessDenied';

    constructor() {
        super('error.storage.accessDenied', 403);
    }
}

export class StorageFileTypeNotAllowedError extends DomainError {
    readonly code = 'error.storage.fileTypeNotAllowed';

    constructor() {
        super('error.storage.fileTypeNotAllowed', 400);
    }
}

export class StorageFileTooLargeError extends DomainError {
    readonly code = 'error.storage.fileTooLarge';

    constructor() {
        super('error.storage.fileTooLarge', 400);
    }
}

export class StorageUploadRateLimitedError extends DomainError {
    readonly code = 'error.storage.uploadRateLimited';

    constructor() {
        super('error.storage.uploadRateLimited', 429);
    }
}
