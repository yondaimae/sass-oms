import {describe, it, expect, afterAll} from 'vitest';
import {prisma} from '@/server/share/libs/prisma';

// Integration: ยิง dev DB จริง (DATABASE_URL) — ตรวจผลของ migration ที่ถอด FK จาก PlatformAdmin ไป Profile (phase 6)
// ดู docs/fix/architecture/phase6-boundary-closeout.md
describe.skipIf(!process.env.DATABASE_URL)('platform admin → profile foreign key (phase 6)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule E: platform admins no longer have a foreign key into profiles', async () => {
        const found = await prisma.$queryRaw<{ conname: string }[]>`
            SELECT conname FROM pg_constraint WHERE conname = 'PlatformAdmin_profileId_fkey'`;
        expect(found).toEqual([]);
    });
});
