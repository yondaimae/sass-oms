import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {
    ExpiryReminderCandidate,
    ExpiryReminderKey,
    ITenantExpiryReminderRepository,
} from "@/server/tenant/domain/repositories/tenantExpiryReminder.repository";

// อีเมลเตือนหมดอายุ (B5) — Tenant/Plan/TenantExpiryReminder อยู่ใน tenant domain เดียวกันทั้งหมด
// ดู docs/feature/tenant/plan-expiry-reminder-email.md
export class TenantExpiryReminderPrismaRepository implements ITenantExpiryReminderRepository {
    constructor(private readonly client: PrismaClient | ITransactionClient) {
    }

    async findCandidates(from: Date, to: Date): Promise<ExpiryReminderCandidate[]> {
        const tenants = await this.client.tenant.findMany({
            where: {
                deletedAt: null,
                OR: [
                    {status: 'TRIALING', trialEndsAt: {gte: from, lte: to}},
                    {status: {in: ['ACTIVE', 'PAST_DUE']}, currentPeriodEnd: {gte: from, lte: to}},
                ],
            },
            select: {id: true, status: true, trialEndsAt: true, currentPeriodEnd: true, plan: {select: {name: true}}},
        });
        return tenants.map((tenant) => ({
            tenantId: tenant.id,
            planName: tenant.plan.name,
            status: tenant.status,
            trialEndsAt: tenant.trialEndsAt,
            currentPeriodEnd: tenant.currentPeriodEnd,
        }));
    }

    // insert ครั้งเดียว — skipDuplicates ข้ามแถวที่ unique (tenantId, stage, periodEnd) ชนกับรอบก่อน แล้วคืนเฉพาะแถวที่ insert ได้จริง
    async claim(keys: ExpiryReminderKey[]): Promise<ExpiryReminderKey[]> {
        if (keys.length === 0) return [];
        return this.client.tenantExpiryReminder.createManyAndReturn({
            data: keys.map(({tenantId, stage, periodEnd}) => ({tenantId, stage, periodEnd})),
            skipDuplicates: true,
            select: {tenantId: true, stage: true, periodEnd: true},
        });
    }
}
