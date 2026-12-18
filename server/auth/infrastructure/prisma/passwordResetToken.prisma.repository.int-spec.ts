import {describe, it, expect, afterAll, beforeEach} from 'vitest';
import {randomUUID} from 'crypto';
import {prisma} from '@/server/share/libs/prisma';
import {PasswordResetTokenPrismaRepository} from './passwordResetToken.prisma.repository';

// Integration: ยิง DB dev จริง — claim ต้อง atomic ข้าม connection จึงใช้ transaction rollback ไม่ได้ (2 request = 2 connection)
// tokenHash ทุกแถวมี prefix เฉพาะของ spec นี้ (ไม่ชน hash จริงที่เป็น hex 64 ตัว) และล้างทิ้งทุกครั้ง
// S4 — docs/fix/security/audit-small-items.md
const PREFIX = `itest-${Date.now()}`;

describe.skipIf(!process.env.DATABASE_URL)('PasswordResetTokenPrismaRepository (DB)', () => {
    const repo = new PasswordResetTokenPrismaRepository(prisma);
    const cleanUp = () => prisma.passwordResetToken.deleteMany({where: {tokenHash: {startsWith: PREFIX}}});
    const newToken = async (expiresInMinutes = 60) => {
        const tokenHash = `${PREFIX}-${randomUUID().slice(0, 8)}`;
        const userId = randomUUID();
        await repo.create(userId, tokenHash, new Date(Date.now() + expiresInMinutes * 60 * 1000));
        return {tokenHash, userId};
    };

    beforeEach(cleanUp);
    afterAll(async () => {
        await cleanUp();
        await prisma.$disconnect();
    });

    it('claims a valid token once and returns its userId', async () => {
        const {tokenHash, userId} = await newToken();

        expect(await repo.claim(tokenHash)).toEqual({userId});
        expect(await repo.claim(tokenHash)).toBeNull();
    });

    it('Rule B: claims a token only once under concurrent requests', async () => {
        const {tokenHash, userId} = await newToken();

        const results = await Promise.all([repo.claim(tokenHash), repo.claim(tokenHash), repo.claim(tokenHash)]);

        expect(results.filter((r) => r !== null)).toEqual([{userId}]);
    }, 30000);

    it('does not claim an expired token', async () => {
        const {tokenHash} = await newToken(-1);

        expect(await repo.claim(tokenHash)).toBeNull();
    });

    it('Rule C: a released token can be claimed again', async () => {
        const {tokenHash, userId} = await newToken();
        await repo.claim(tokenHash);

        await repo.release(tokenHash);

        expect(await repo.claim(tokenHash)).toEqual({userId});
    });
});
