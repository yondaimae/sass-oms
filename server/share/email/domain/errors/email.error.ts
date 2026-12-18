import {DomainError} from "@/server/share/domain/errors/domain.error";

export class InvalidEmailError extends DomainError {
    readonly code = 'error.email.invalid';

    constructor() {
        super('error.email.invalid', 400);
    }
}
