import {describe, it, expect, vi, beforeEach} from 'vitest';

// container สร้าง Supabase/logger จริง — mock ให้สร้างได้โดยไม่ต่อ network
const remove = vi.fn();
vi.mock('@/server/share/libs/supabase/admin', () => ({supabaseAdmin: {storage: {from: () => ({remove: (...args: unknown[]) => remove(...args)})}}}));
vi.mock('@/server/share/libs/prisma', () => ({prisma: {storageObject: {deleteMany: vi.fn().mockResolvedValue({count: 1})}}}));
vi.mock('@/server/logger/infrastructure/winston/winston.logger', () => ({WinstonLogger: class {debug() {} info() {} error() {} warn() {}}}));
vi.mock('@/server/share/libs/traceContext', () => ({
    getAuditContext: () => ({traceId: 't-1', audit: {ip: '1.1.1.1', userAgent: 'ua', actorId: 'actor-1', workSpaceId: 'ws-MINE'}}),
}));

import {storageContainer} from './storage.container';
import {storagePublicService} from './storagePublic.container';
import {StorageAccessDeniedError} from '@/server/storage/domain/errors/storage.error';

// การลบไฟล์ทำได้ทาง Public Service เท่านั้น (action กลางถูกลบแล้ว) — domain ผู้เรียกตรวจเองแล้วว่าไม่มีรายการอ้างถึง (tenant: แนบสลิป
// ไม่สำเร็จ / billing: แทนที่หรือลบสลิปค่าเช่า) ดู docs/fix/storage/storage-action-permission.md, docs/fix/security/api-hardening.md
describe('storage delete wiring', () => {
    beforeEach(() => {
        remove.mockReset();
        remove.mockResolvedValue({error: null});
    });

    it('the action container no longer exposes a delete use case', () => {
        expect(storageContainer()).not.toHaveProperty('storageDeleteUseCase');
    });

    it.each([
        ['platFormSlip', 'plan-purchases/ws-MINE/slip.png'],
        ['platFormSlip', 'plan-purchases/ws-MINE/slip.png'],
    ])('a domain cleanup through the Public Service deletes its own slip (%s)', async (bucket, path) => {
        await storagePublicService().delete(path, bucket);

        expect(remove).toHaveBeenCalledWith([path]);
    });

    it('the Public Service still refuses a slip outside the caller\'s workspace', async () => {
        await expect(storagePublicService().delete('plan-purchases/ws-OTHER/slip.png', 'platFormSlip'))
            .rejects.toBeInstanceOf(StorageAccessDeniedError);
        expect(remove).not.toHaveBeenCalled();
    });
});
