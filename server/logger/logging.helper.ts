import {ILogger} from "./domain/repositories/logger.interface";
import {ErrorPayload} from "./errorPayload.dto";
import {buildErrorMeta} from "./errorMeta";
import {getErrorDetails} from "../share/libs/helper";
import type {AuditContext, AuditPayload} from "./auditPayload.dto";
import {redactForLog} from "./logRedaction";

type AuditActorType = 'USER' | 'SYSTEM' | 'API';

export interface AuditLogParams extends AuditContext {
    traceId?: string;
    action: string;
    domain?: string;
    entityType: string;
    entityId?: string;
    input?: unknown;
    result?: unknown;
    before?: unknown;
    after?: unknown;
    metadata?: unknown;
    actorType?: AuditActorType;
    actorId?: string;
}

interface LogAuditFailParams extends AuditLogParams {
    error: unknown;
}

interface LogErrorParams {
    traceId?: string;
    layer?: string;
    action: string;
    error: unknown;
    replay?: ErrorPayload['replay'];
}

const buildAuditPayload = (params: AuditLogParams): AuditPayload => {
    const resolvedActorType = params.actorType ?? (params.actorId ? 'USER' : undefined);
    return {
        audit: true,
        traceId: params.traceId,
        action: params.action,
        domain: params.domain,
        // ห้าม PII ใน log — hash อีเมล ปิดชื่อ/เบอร์/รหัสผ่าน ทุก field ที่เป็นข้อมูล (docs/fix/logger/pii-in-logs.md)
        input: redactForLog(params.input),
        result: redactForLog(params.result),
        entityType: params.entityType,
        entityId: params.entityId,
        actorType: resolvedActorType,
        actorId: params.actorId,
        ip: params.ip,
        userAgent: params.userAgent,
        before: redactForLog(params.before),
        after: redactForLog(params.after),
        metadata: redactForLog(params.metadata),
    };
};

export const logAuditSuccess = (logger: ILogger, message: string, params: AuditLogParams): void => {
    logger.info(message, buildAuditPayload(params));
};

// read สำเร็จ (รวม read ผ่าน Public Service) — log ที่ระดับ debug จึงไม่ลง AuditLog (PrismaTransport ระดับ info) พร้อม traceId
// ไว้ไล่ตามได้ — กรณีล้มเหลวยังใช้ logAuditFail ลง AuditLog เสมอ — mutation ใช้ logAuditSuccess — ข้อยกเว้นเดียวคือ read ที่ให้
// สิทธิ์เข้าถึงไฟล์ (signed URL/สลิป) ที่ยังใช้ logAuditSuccess ดู CLAUDE.md § Public Service Layer และ
// docs/fix/architecture/phase1-boundary-rules-and-tooling.md
export const logReadSuccess = (logger: ILogger, message: string, params: AuditLogParams): void => {
    logger.debug(message, buildAuditPayload(params));
};

export const logAuditFail = (logger: ILogger, message: string, params: LogAuditFailParams): void => {
    const {message: errorMessage} = getErrorDetails(params.error);
    const {code, type} = buildErrorMeta(params.error);
    const metadata = {
        ...(params.metadata ?? {}),
        status: 'FAIL',
        code,
        type,
        message: errorMessage,
    };
    logger.info(message, buildAuditPayload({...params, metadata}));
};

export const logError = (logger: ILogger, message: string, params: LogErrorParams): void => {
    const {message: errorMessage, stack: errorStack} = getErrorDetails(params.error);
    const {isExpected, code, type} = buildErrorMeta(params.error);
    const errorPayload: ErrorPayload = {
        traceId: params.traceId,
        code,
        type,
        isExpected,
        layer: params.layer ?? 'application',
        action: params.action,
        message: errorMessage,
        stack: errorStack,
        replay: redactForLog(params.replay),
    };
    logger.error(message, errorPayload);
};
