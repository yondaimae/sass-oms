import {describe, it, expect, afterAll} from 'vitest';
import {prisma} from '@/server/share/libs/prisma';

// Integration: ยิง dev DB จริง (DATABASE_URL) — ตรวจผลของ migration ที่ถอด FK จาก billing ไป rooms (phase 5b)
// ดู docs/fix/architecture/phase5b-billing-room-boundary.md
const DROPPED = [
    'Adjustment_roomId_fkey',
    'RoomSubscription_roomId_fkey',
    'SpecialCharge_roomId_fkey',
    'Invoice_roomId_fkey',
];

describe.skipIf(!process.env.DATABASE_URL)('billing → rooms foreign keys (phase 5b)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule H: billing tables no longer have foreign keys into rooms', async () => {
        const found = await prisma.$queryRaw<{ conname: string }[]>`
            SELECT conname FROM pg_constraint WHERE conname = ANY(${DROPPED})`;
        expect(found).toEqual([]);
    });
});
