import {describe, it, expect, afterAll} from 'vitest';
import {prisma} from '@/server/share/libs/prisma';

// Integration: ยิง dev DB จริง (DATABASE_URL) — ตรวจผลของ migration ที่ถอด FK จาก billing ไป WorkSpaces (phase 5a)
// ดู docs/fix/architecture/phase5a-billing-workspace-boundary.md
const DROPPED = [
    'BillingConfig_workspaceId_fkey',
    'UtilitySetting_workSpaceId_fkey',
    'CommonExpense_workSpaceId_fkey',
    'Adjustment_workSpaceId_fkey',
    'RoomSubscription_workSpaceId_fkey',
    'SpecialCharge_workSpaceId_fkey',
    'BillingCycle_workSpaceId_fkey',
];

describe.skipIf(!process.env.DATABASE_URL)('billing → workspaces foreign keys (phase 5a)', () => {
    afterAll(() => prisma.$disconnect());

    it('Rule D: billing tables no longer have foreign keys into workspaces', async () => {
        const found = await prisma.$queryRaw<{ conname: string }[]>`
            SELECT conname FROM pg_constraint WHERE conname = ANY(${DROPPED})`;
        expect(found).toEqual([]);
    });
});
