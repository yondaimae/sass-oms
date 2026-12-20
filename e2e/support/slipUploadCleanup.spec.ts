import {describe, it, expect} from 'vitest';
import {MAX_UPLOADS_PER_WINDOW_BY_BUCKET, UPLOAD_LIMIT_WINDOW_MINUTES} from '@/server/storage/domain/services/storageUploadLimit.service';
import {PLAN_PURCHASE_SLIP_FOLDER, PLATFORM_SLIP_BUCKET, WORKSPACE_BUCKET} from '@/server/share/constants/storageBuckets';
import {assertCleanupScope, assertSlipUploadBudget, selectRunSlipUploads, UploadRow} from './slipUploadCleanup';

// E2E ที่อัปโหลดสลิปใช้โควตาจริงของบัญชี E2E (limit ต่อผู้ใช้ต่อ bucket ใน 60 นาที) — ต้องคืนโควตาด้วยการลบเฉพาะของที่รอบนั้นสร้าง
// และหยุดก่อนเริ่มถ้าโควตาไม่พอ ดู docs/fix/billing/plan-purchase-slip-upload.md (Q3, Rule A/B)
const ACTOR = 'profile-e2e';
const WS = 'ws-e2e';
const RUN_START = new Date('2026-11-19T16:00:00.000Z');
const scope = {
    actorId: ACTOR, bucket: PLATFORM_SLIP_BUCKET, folder: PLAN_PURCHASE_SLIP_FOLDER, workSpaceId: WS,
    preRunIds: ['old-1'], runStartedAt: RUN_START,
};
const row = (over: Partial<UploadRow> = {}): UploadRow => ({
    id: 'new-1', bucket: PLATFORM_SLIP_BUCKET, actorId: ACTOR,
    path: `${PLAN_PURCHASE_SLIP_FOLDER}/${WS}/1794-abc.png`, createdAt: new Date('2026-11-19T16:01:00.000Z'), ...over,
});

describe('selectRunSlipUploads — Rule A: clean up only what this run uploaded', () => {
    it('selects only uploads this run created for the E2E account', () => {
        const mine = row();
        const rows = [
            mine,
            row({id: 'other-actor', actorId: 'someone-else'}),
            row({id: 'other-bucket', bucket: WORKSPACE_BUCKET}),
            row({id: 'other-ws', path: `${PLAN_PURCHASE_SLIP_FOLDER}/ws-other/1.png`}),
            row({id: 'other-folder', path: `payments/${WS}/1.png`}),
            row({id: 'old-1'}), // อยู่ก่อนรอบนี้ (snapshot) แม้เวลาจะอยู่ในรอบ
            row({id: 'before-start', createdAt: new Date('2026-11-19T15:59:59.000Z')}),
            row({id: 'no-actor', actorId: null}),
        ];

        expect(selectRunSlipUploads(rows, scope).map((r) => r.id)).toEqual(['new-1']);
    });
});

describe('assertCleanupScope — Rule A: never delete more than the run made', () => {
    it('allows the uploads the spec made', () => {
        expect(() => assertCleanupScope([row(), row({id: 'new-2'})], {actorId: ACTOR, maxUploads: 2})).not.toThrow();
    });

    it('refuses to delete anything when more rows match than the spec uploaded', () => {
        const three = [row(), row({id: 'new-2'}), row({id: 'new-3'})];
        expect(() => assertCleanupScope(three, {actorId: ACTOR, maxUploads: 2})).toThrow(/3 .*max 2/);
    });

    it('refuses to delete anything when a selected row belongs to another account', () => {
        expect(() => assertCleanupScope([row({actorId: 'someone-else'})], {actorId: ACTOR, maxUploads: 2})).toThrow(/someone-else/);
    });
});

describe('assertSlipUploadBudget — Rule B: stop before touching data when the quota cannot cover the run', () => {
    const now = new Date('2026-11-19T16:10:00.000Z');
    const oldestAt = new Date('2026-11-19T15:55:00.000Z');
    const max = MAX_UPLOADS_PER_WINDOW_BY_BUCKET[PLATFORM_SLIP_BUCKET];

    it('refuses to start when fewer uploads remain than the spec needs', () => {
        expect(() => assertSlipUploadBudget({bucket: PLATFORM_SLIP_BUCKET, recentUploads: max - 2, needed: 2, oldestAt, now})).not.toThrow();
        expect(() => assertSlipUploadBudget({bucket: PLATFORM_SLIP_BUCKET, recentUploads: max - 1, needed: 2, oldestAt, now}))
            .toThrow(`${max - 1}/${max}`);
    });

    it('tells when the oldest counted upload leaves the window', () => {
        const freeAt = new Date(oldestAt.getTime() + UPLOAD_LIMIT_WINDOW_MINUTES * 60_000);
        const hhmm = freeAt.toISOString().slice(11, 16);
        expect(() => assertSlipUploadBudget({bucket: PLATFORM_SLIP_BUCKET, recentUploads: max, needed: 2, oldestAt, now}))
            .toThrow(`${hhmm} UTC`);
    });

    it('reads the limit and window from the server rule, not a copy', () => {
        // S2b — bucket สลิปค่าเช่าถูกลบ ใช้ bucket workspace (limit ต่างจากสลิปค่าแผน) เป็นตัวเทียบแทน
        const otherMax = MAX_UPLOADS_PER_WINDOW_BY_BUCKET[WORKSPACE_BUCKET];
        expect(otherMax).not.toBe(max);
        expect(() => assertSlipUploadBudget({bucket: WORKSPACE_BUCKET, recentUploads: otherMax - 2, needed: 2, oldestAt, now})).not.toThrow();
        expect(() => assertSlipUploadBudget({bucket: WORKSPACE_BUCKET, recentUploads: otherMax - 1, needed: 2, oldestAt, now})).toThrow();
    });
});
