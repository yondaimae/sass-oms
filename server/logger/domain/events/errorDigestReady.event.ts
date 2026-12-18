import {DomainEvent} from "@/server/share/events/domain/domainEvent";
import {ErrorDigestSummary} from "@/server/logger/domain/repositories/errorDigest.repository";

export const ERROR_DIGEST_READY_EVENT = 'logger.errorDigest.ready';

// มี error ที่ระบบไม่ได้จัดการในช่วงที่สรุป — notification ส่งอีเมลให้ platform admin ดู docs/feature/logger/error-digest-email.md
export class ErrorDigestReadyEvent extends DomainEvent {
    readonly eventName = ERROR_DIGEST_READY_EVENT;

    constructor(readonly since: Date, readonly until: Date, readonly summary: ErrorDigestSummary) {
        super();
    }
}
