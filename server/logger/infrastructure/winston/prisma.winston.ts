import {randomBytes} from "node:crypto";
import Transport from 'winston-transport';
import {ErrorPayload} from "../../errorPayload.dto";
import {AuditPayload} from "../../auditPayload.dto";
import {EXPECTED_CODES} from "../../errorMeta";
import {isEncryptedFieldKey, isSecretKey} from "../../logRedaction";
import {PrismaClient} from "@/server/share/libs/prisma";

interface PrismaTransportOptions extends Transport.TransportStreamOptions {
    prisma: PrismaClient;
}

const SENSITIVE_KEYS = new Set([
    'password',
    'pass',
    'pwd',
    'salt',
    'mobile',
    'phone',
]);
const PASSWORD_REPLACEMENT = '***';
const MOBILE_MASK_SUFFIX = '****';

const isErrorPayload = (info: unknown): info is ErrorPayload => {
    if (!info || typeof info !== 'object') return false;
    const payload = info as Record<string, unknown>;
    return typeof payload.layer === 'string'
        && typeof payload.action === 'string'
        && typeof payload.message === 'string';
};

const isAuditPayload = (info: unknown): info is AuditPayload => {
    if (!info || typeof info !== 'object') return false;
    const payload = info as Record<string, unknown>;
    return payload.audit === true && typeof payload.action === 'string';
};

const sanitizeSensitive = (value: unknown, seen = new WeakMap<object, unknown>()): unknown => {
    if (!value || typeof value !== 'object') return value;
    if (seen.has(value)) return seen.get(value);

    if (Array.isArray(value)) {
        const sanitizedArray = value.map(item => sanitizeSensitive(item, seen));
        seen.set(value, sanitizedArray);
        return sanitizedArray;
    }

    const sanitizedObject: Record<string, unknown> = {};
    seen.set(value, sanitizedObject);
    for (const [key, item] of Object.entries(value)) {
        const normalizedKey = key.toLowerCase();
        // token/ความลับ — กติกาเดียวกับ redactForLog (เดิม refreshToken/accessToken ใน SENSITIVE_KEYS เป็น camelCase จึงไม่เคย match key ที่ lowercase แล้ว)
        // F5 — บัญชี/PromptPay/QR/ที่อยู่ — กติกาเดียวกับ redactForLog
        if (isEncryptedFieldKey(normalizedKey) && item !== null && item !== undefined) {
            sanitizedObject[key] = PASSWORD_REPLACEMENT;
            continue;
        }
        if (isSecretKey(normalizedKey) && typeof item === 'string') {
            sanitizedObject[key] = PASSWORD_REPLACEMENT;
            continue;
        }
        if (SENSITIVE_KEYS.has(normalizedKey)) {
            if (normalizedKey === 'mobile' || normalizedKey === 'phone') {
                if (typeof item === 'string') {
                    const prefix = item.slice(0, 6);
                    sanitizedObject[key] = prefix ? `${prefix}${MOBILE_MASK_SUFFIX}` : MOBILE_MASK_SUFFIX;
                } else {
                    sanitizedObject[key] = MOBILE_MASK_SUFFIX;
                }
            } else {
                sanitizedObject[key] = PASSWORD_REPLACEMENT;
            }
            continue;
        }
        sanitizedObject[key] = sanitizeSensitive(item, seen);
    }
    return sanitizedObject;
};

export class PrismaTransport extends Transport {
    private prisma: PrismaClient;

    constructor(options: PrismaTransportOptions) {
        super(options);
        this.prisma = options.prisma;
    }

    public async log(info: any, callback: () => void): Promise<void> {
        setImmediate(() => {
            this.emit('logged', info);
        });

        try {
            if (info?.level === 'error' && isErrorPayload(info)) {
                if ((typeof info.code === 'string' && EXPECTED_CODES.has(info.code))) {
                    callback();
                    return;
                }
                await this.writeErrorLog(info as ErrorPayload & Record<string, unknown>);
            }

            if (info?.level === 'info' && isAuditPayload(info)) {
                await this.writeAuditLog(info as AuditPayload & Record<string, unknown>);
            }
        } catch (err: unknown) {
            console.error('Error logging to Prisma/MySQL:', err);
        }

        callback();
    }

    private buildErrorLogData(info: ErrorPayload & Record<string, unknown>) {
        const {
            stack,
            traceId,
            layer,
            action,
            message,
            replay,
            code,
            type: _type,
            isExpected,
            entityType,
            entityId,
            ...metadata
        } = info;
        const mergedReplay = replay ?? (Object.keys(metadata).length ? metadata : undefined);
        const sanitizedReplay = mergedReplay ? sanitizeSensitive(mergedReplay) : undefined;
        const resolvedEntityType = typeof entityType === 'string' ? entityType : replay?.domain;

        return {
            traceId: traceId ?? randomBytes(6).toString('hex'),
            layer,
            action,
            entityType: resolvedEntityType,
            entityId: typeof entityId === 'string' ? entityId : undefined,
            message,
            stack,
            replay: sanitizedReplay,
            // แยก bug จริงออกจาก error ที่คาดไว้แล้ว (DomainError) — อีเมลสรุป error นับเฉพาะ isExpected = false
            // ดู docs/feature/logger/error-digest-email.md
            isExpected: typeof isExpected === 'boolean' ? isExpected : undefined,
            code: typeof code === 'string' ? code : undefined,
        } as any;
    }

    private async writeErrorLog(info: ErrorPayload & Record<string, unknown>): Promise<void> {
        const data = this.buildErrorLogData(info);
        await this.prisma.errorLog.create({data});
    }

    private buildAuditLogData(info: AuditPayload & Record<string, unknown>) {
        const {
            audit: _audit,
            level: _level,
            message: _message,
            traceId,
            action,
            domain,
            input,
            result,
            entityType,
            entityId,
            actorType,
            actorId,
            actorName,
            ip,
            userAgent,
            before,
            after,
            metadata,
            ...extra
        } = info;

        const mergedMetadata = metadata ?? (Object.keys(extra).length ? extra : undefined);
        const resolvedEntityType = typeof entityType === 'string' ? entityType : domain;

        return {
            traceId: traceId ?? randomBytes(6).toString('hex'),
            action,
            domain,
            input: input ? sanitizeSensitive(input) : undefined,
            result: result ? sanitizeSensitive(result) : undefined,
            entityType: resolvedEntityType,
            entityId: typeof entityId === 'string' ? entityId : undefined,
            actorType,
            actorId,
            actorName,
            ip,
            userAgent,
            before: before ? sanitizeSensitive(before) : undefined,
            after: after ? sanitizeSensitive(after) : undefined,
            metadata: mergedMetadata ? sanitizeSensitive(mergedMetadata) : undefined,
        } as any;
    }

    private async writeAuditLog(info: AuditPayload & Record<string, unknown>): Promise<void> {
        const data = this.buildAuditLogData(info);
        if (!data.entityType) return;
        await this.prisma.auditLog.create({data});
    }
}
