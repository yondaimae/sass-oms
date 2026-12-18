import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IPasswordResetAttemptRepository} from "@/server/auth/domain/repositories/passwordResetAttempt.repository";
import {hashAttemptKey} from "@/server/share/libs/crypto/logHash";

type PrismaClientLike = PrismaClient | ITransactionClient;

// F5 — คอลัมน์ email เก็บ HMAC ของอีเมล (trim + lowercase) ไม่ใช่อีเมลดิบ ดู docs/fix/security/encrypt-remaining-pii-f5.md
export class PasswordResetAttemptPrismaRepository implements IPasswordResetAttemptRepository {
    constructor(private readonly client: PrismaClientLike, private readonly hash: (value: string) => string = hashAttemptKey) {
    }

    private emailKey(email: string): string {
        return this.hash(`email:${email.trim().toLowerCase()}`);
    }

    async countRecentAttempts(email: string, windowMinutes: number): Promise<number> {
        const since = new Date(Date.now() - windowMinutes * 60 * 1000);
        return this.client.passwordResetAttempt.count({
            where: {email: this.emailKey(email), createdAt: {gte: since}},
        });
    }

    async recordAttempt(email: string): Promise<void> {
        await this.client.passwordResetAttempt.create({data: {email: this.emailKey(email)}});
    }

    async deleteOlderThan(cutoff: Date): Promise<number> {
        const {count} = await this.client.passwordResetAttempt.deleteMany({where: {createdAt: {lt: cutoff}}});
        return count;
    }
}
