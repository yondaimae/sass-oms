import {ITransactionClient, PrismaClient} from "@/server/share/libs/prisma";
import {IPasswordResetTokenRepository} from "@/server/auth/domain/repositories/passwordResetToken.repository";

type PrismaClientLike = PrismaClient | ITransactionClient;

export class PasswordResetTokenPrismaRepository implements IPasswordResetTokenRepository {
    constructor(private readonly client: PrismaClientLike) {
    }

    async create(userId: string, tokenHash: string, expiresAt: Date): Promise<void> {
        await this.client.passwordResetToken.create({data: {userId, tokenHash, expiresAt}});
    }

    // UPDATE ... WHERE usedAt IS NULL — Postgres ล็อกแถวระหว่าง update จึงมีแค่ request เดียวที่ได้แถวกลับมา
    async claim(tokenHash: string): Promise<{ userId: string } | null> {
        const now = new Date();
        const [claimed] = await this.client.passwordResetToken.updateManyAndReturn({
            where: {tokenHash, usedAt: null, expiresAt: {gt: now}},
            data: {usedAt: now},
            select: {userId: true},
        });
        return claimed ? {userId: claimed.userId} : null;
    }

    async release(tokenHash: string): Promise<void> {
        await this.client.passwordResetToken.updateMany({
            where: {tokenHash, usedAt: {not: null}}, data: {usedAt: null},
        });
    }

    async deleteExpiredBefore(cutoff: Date): Promise<number> {
        const {count} = await this.client.passwordResetToken.deleteMany({where: {expiresAt: {lt: cutoff}}});
        return count;
    }
}
