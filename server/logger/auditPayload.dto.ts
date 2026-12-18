export interface AuditPayload {
    audit: true;
    traceId?: string;
    action: string;
    domain?: string;
    input?: unknown;
    result?: unknown;
    entityType?: string;
    entityId?: string;
    actorType?: 'USER' | 'SYSTEM' | 'API';
    actorId?: string;
    actorName?: string;
    ip?: string;
    userAgent?: string;
    before?: unknown;
    after?: unknown;
    metadata?: unknown;
}

export interface AuditContext {
    actorId?: string;
    ip?: string;
    userAgent?: string;
}
