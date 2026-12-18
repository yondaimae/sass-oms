import {IErrorDigestRepository} from "@/server/logger/domain/repositories/errorDigest.repository";
import {IEventBus} from "@/server/share/events/domain/eventBus.interface";
import {ErrorDigestReadyEvent} from "@/server/logger/domain/events/errorDigestReady.event";

const DIGEST_WINDOW_MS = 24 * 60 * 60 * 1000;
const DIGEST_GROUP_LIMIT = 20;

export interface ErrorDigestRunResult {
    unexpectedTotal: number;
    expectedTotal: number;
    sent: boolean;
}

// job รายวัน: สรุป error ที่ระบบไม่ได้จัดการใน 24 ชม. ที่ผ่านมา — ไม่มี = ไม่ส่งอีเมล ดู docs/feature/logger/error-digest-email.md
export class ErrorDigestRunOrchestrator {
    constructor(
        private readonly repository: IErrorDigestRepository,
        private readonly eventBus: IEventBus,
    ) {
    }

    async execute(now: Date): Promise<ErrorDigestRunResult> {
        const since = new Date(now.getTime() - DIGEST_WINDOW_MS);
        const summary = await this.repository.summarizeSince(since, DIGEST_GROUP_LIMIT);
        const sent = summary.unexpectedTotal > 0;
        if (sent) await this.eventBus.publish(new ErrorDigestReadyEvent(since, now, summary));
        return {unexpectedTotal: summary.unexpectedTotal, expectedTotal: summary.expectedTotal, sent};
    }
}
