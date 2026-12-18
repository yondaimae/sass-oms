import {DomainError} from "@/server/share/domain/errors/domain.error";

export class BillingConfigExistError extends DomainError {
    readonly code = 'error.billing.billingConfigExist';

    constructor() {
        super('error.billing.billingConfigExist', 400);
    }
}

export class BillingConfigNotFoundError extends DomainError {
    readonly code = 'error.billing.billingConfigNotFound';

    constructor() {
        super('error.billing.billingConfigNotFound', 404);
    }
}

export class BillingConfigCutoffDayLockedError extends DomainError {
    readonly code = 'error.billing.billingConfigCutoffDayLocked';

    constructor() {
        super('error.billing.billingConfigCutoffDayLocked', 400);
    }
}
