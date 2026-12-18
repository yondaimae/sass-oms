import {DomainError} from "@/server/share/domain/errors/domain.error";

export class NotPlatformAdminError extends DomainError {
    readonly code = 'error.platformAdmin.forbidden';

    constructor() {
        super('error.platformAdmin.forbidden', 403);
    }
}
