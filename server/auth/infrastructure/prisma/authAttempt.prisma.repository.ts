import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IAuthAttemptRepository} from "@/server/auth/domain/repositories/authAttempt.repository";
import {AuthAttemptScope} from "@/server/auth/domain/services/authRateLimit.service";
import {hashAttemptKey} from "@/server/share/libs/crypto/logHash";

type PrismaClientLike = PrismaClient | ITransactionClient;

// ต้อง construct ด้วย top-level `prisma` เท่านั้น (ดูเหตุผลที่ IAuthAttemptRepository)
// F5 — key (email/IP) เก็บเป็น HMAC เท่านั้น — เทียบเท่ากันได้เหมือนเดิม, scope คง plaintext ดู docs/fix/security/encrypt-remaining-pii-f5.md
export class AuthAttemptPrismaRepository implements IAuthAttemptRepository {
    constructor(private readonly client: PrismaClientLike, private readonly hash: (value: string) => string = hashAttemptKey) {
    }

    async count(scope: AuthAttemptScope, key: string, windowMinutes: number): Promise<number> {
        const since = new Date(Date.now() - windowMinutes * 60 * 1000);
        return this.client.authAttempt.count({where: {scope, key: this.hash(key), createdAt: {gte: since}}});
    }

    async record(scope: AuthAttemptScope, key: string): Promise<void> {
        await this.client.authAttempt.create({data: {scope, key: this.hash(key)}});
    }

    async clear(scope: AuthAttemptScope, key: string): Promise<void> {
        await this.client.authAttempt.deleteMany({where: {scope, key: this.hash(key)}});
    }

    async deleteOlderThan(cutoff: Date): Promise<number> {
        const {count} = await this.client.authAttempt.deleteMany({where: {createdAt: {lt: cutoff}}});
        return count;
    }
}
