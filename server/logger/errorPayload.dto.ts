import type {ErrorDomainType} from "./errorDomain";

export interface ErrorPayload {
    traceId?: string;
    layer: string;
    action: string;
    message: string;
    stack?: string;
    code?: string;
    type?: string;
    isExpected?: boolean;
    entityType?: string;
    entityId?: string;
    replay?: {
        input: unknown;
        domain: ErrorDomainType;
    };
}
