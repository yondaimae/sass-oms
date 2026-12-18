import {
    ExpiryReminderKey,
    ITenantExpiryReminderRepository
} from "@/server/tenant/domain/repositories/tenantExpiryReminder.repository";
import {IEventBus} from "@/server/share/events/domain/eventBus.interface";
import {
    evaluateExpiryReminder,
    ExpiryReminder,
    GRACE_PERIOD_DAYS,
    TRIAL_ENDING_WARNING_DAYS,
} from "@/server/tenant/domain/services/tenantStatusEvaluation.service";
import {TenantExpiryReminderDueEvent} from "@/server/tenant/domain/events/tenantExpiryReminderDue.event";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface TenantExpiryReminderRunResult {
    evaluated: number; // tenant ในหน้าต่างเวลา
    due: number; // ถึงเวลาเตือนตามกติกา
    claimed: number; // จองได้ใหม่ = ส่งอีเมลรอบนี้ (ที่เหลือเคยส่งไปแล้ว)
}

const keyOf = (k: ExpiryReminderKey) => `${k.tenantId}|${k.stage}|${k.periodEnd.getTime()}`;

// job รายวัน (B5): หา tenant ที่ใกล้/เพิ่งหมดอายุ → ตัดสินด้วยกติกาเดียวกับ banner → จองกันซ้ำ → publish event เฉพาะที่จองได้ใหม่
// at-most-once: จองก่อนส่ง อีเมลล้มเหลวไม่ retry ดู docs/feature/tenant/plan-expiry-reminder-email.md
export class TenantExpiryReminderRunOrchestrator {
    constructor(
        private readonly reminderRepository: ITenantExpiryReminderRepository,
        private readonly eventBus: IEventBus,
    ) {
    }

    async execute(now: Date): Promise<TenantExpiryReminderRunResult> {
        // ย้อนหลังเกินช่วงผ่อนผัน 1 วัน: job พลาดไปวันสองวันยังส่งทัน แต่ deploy ครั้งแรกไม่ยิงใส่ tenant ที่หมดไปนานแล้ว
        const from = new Date(now.getTime() - (GRACE_PERIOD_DAYS + 1) * DAY_MS);
        const to = new Date(now.getTime() + TRIAL_ENDING_WARNING_DAYS * DAY_MS);
        const candidates = await this.reminderRepository.findCandidates(from, to);

        const due = candidates
            .map((candidate) => ({candidate, reminder: evaluateExpiryReminder(candidate, now.getTime())}))
            .filter((row): row is { candidate: typeof row.candidate; reminder: ExpiryReminder } => row.reminder !== null);
        if (due.length === 0) {
            return {evaluated: candidates.length, due: 0, claimed: 0};
        }

        const claimed = await this.reminderRepository.claim(
            due.map(({candidate, reminder}) => ({tenantId: candidate.tenantId, stage: reminder.stage, periodEnd: reminder.periodEnd})),
        );
        // correlate กลับด้วย natural key (ไม่อิงลำดับที่ repository คืน)
        const claimedKeys = new Set(claimed.map(keyOf));
        for (const {candidate, reminder} of due) {
            if (!claimedKeys.has(keyOf({tenantId: candidate.tenantId, stage: reminder.stage, periodEnd: reminder.periodEnd}))) continue;
            await this.eventBus.publish(new TenantExpiryReminderDueEvent(
                candidate.tenantId, candidate.planName, reminder.stage, reminder.periodEnd, reminder.daysLeft, reminder.isTrial,
            ));
        }
        return {evaluated: candidates.length, due: due.length, claimed: claimedKeys.size};
    }
}
