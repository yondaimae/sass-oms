import {describe, it, expect} from 'vitest';
import {assertAllowedFolder, resolveStorageScopeId, resolveUploadPermission} from './storageScope.service';
import {StorageAccessDeniedError} from '@/server/storage/domain/errors/storage.error';
import {
    AVATAR_BUCKET,
    AVATAR_FOLDER,
    PAYMENT_METHOD_QR_FOLDER,
    PLAN_PURCHASE_SLIP_FOLDER,
    PLATFORM_SLIP_BUCKET,
    WORKSPACE_BUCKET,
    WORKSPACE_LOGO_FOLDER,
    ALLOWED_STORAGE_FOLDERS,
} from '@/server/share/constants/storageBuckets';

describe('resolveStorageScopeId()', () => {
    it('uses actorId as the scope for the avatars bucket (avatar belongs to a user, not a workspace)', () => {
        const scopeId = resolveStorageScopeId('avatars', {workSpaceId: 'ws-1', actorId: 'actor-1'});
        expect(scopeId).toBe('actor-1');
    });

    it('uses workSpaceId as the scope for the plan-purchase slip bucket', () => {
        const scopeId = resolveStorageScopeId(PLATFORM_SLIP_BUCKET, {workSpaceId: 'ws-1', actorId: 'actor-1'});
        expect(scopeId).toBe('ws-1');
    });

    it('uses workSpaceId as the scope for the workspace bucket', () => {
        const scopeId = resolveStorageScopeId('workspace', {workSpaceId: 'ws-1', actorId: 'actor-1'});
        expect(scopeId).toBe('ws-1');
    });

    it('throws StorageAccessDeniedError when the avatars bucket has no actorId in context', () => {
        expect(() => resolveStorageScopeId('avatars', {workSpaceId: 'ws-1'})).toThrow(StorageAccessDeniedError);
    });

    it('throws StorageAccessDeniedError when a workspace-scoped bucket has no workSpaceId in context', () => {
        expect(() => resolveStorageScopeId('workspace', {actorId: 'actor-1'})).toThrow(StorageAccessDeniedError);
    });
});

// T6 — folder วางหน้า scopeId ใน path จึงต้องเป็นค่าที่ server รู้จักและจับคู่กับ bucket ให้ถูก ดู
// docs/fix/storage/storage-upload-folder-allow-list.md
describe('assertAllowedFolder()', () => {
    it('Rule B: rejects a folder that is valid only for a different bucket', () => {
        expect(() => assertAllowedFolder(PLATFORM_SLIP_BUCKET, WORKSPACE_LOGO_FOLDER)).toThrow(StorageAccessDeniedError);
    });

    it.each(['plan-purchases/ws-2', 'plan-purchases/', '../plan-purchases', 'plan-purchases/..', ''])(
        'Rule C: rejects folder %j for the plan-purchase slip bucket even when it starts with an allowed folder',
        (folder) => {
            expect(() => assertAllowedFolder(PLATFORM_SLIP_BUCKET, folder)).toThrow(StorageAccessDeniedError);
        },
    );

    it('rejects any folder for a bucket that is not on the allow-list', () => {
        expect(() => assertAllowedFolder('secret-bucket', PLAN_PURCHASE_SLIP_FOLDER)).toThrow(StorageAccessDeniedError);
    });

    it.each([
        [AVATAR_BUCKET, AVATAR_FOLDER],
        [WORKSPACE_BUCKET, WORKSPACE_LOGO_FOLDER],
        [WORKSPACE_BUCKET, PAYMENT_METHOD_QR_FOLDER],
        [PLATFORM_SLIP_BUCKET, PLAN_PURCHASE_SLIP_FOLDER],
    ])('Rule D: accepts the %s/%s pair the frontend uploads with', (bucket, folder) => {
        expect(() => assertAllowedFolder(bucket, folder)).not.toThrow();
    });
});

// สมาชิกที่อยู่ใน workspace ไม่ได้แปลว่าแตะไฟล์ของทุก feature ได้ — permission ต่อ folder ตรงกับ action ที่ใช้ไฟล์ต่อ ดู
// docs/fix/storage/storage-action-permission.md
describe('resolveUploadPermission()', () => {
    it.each([
        [WORKSPACE_BUCKET, WORKSPACE_LOGO_FOLDER],
        [WORKSPACE_BUCKET, PAYMENT_METHOD_QR_FOLDER],
    ])('Rule A: requires change_setting to upload a workspace logo or payment QR (%s/%s)', (bucket, folder) => {
        expect(resolveUploadPermission(bucket, folder)).toBe('change_setting');
    });

    // S2b — bucket สลิปค่าเช่า ('slips') ของหอถูกลบ (docs/feature/bakery/S2b-schema-baseline-seed.md)
    it('rejects the removed dorm rent-slip bucket', () => {
        expect(() => resolveUploadPermission('slips', 'payments')).toThrow(StorageAccessDeniedError);
        expect(() => assertAllowedFolder('slips', 'payments')).toThrow(StorageAccessDeniedError);
    });

    it('Rule A + E: requires purchase_plan (not feature-gated) to upload a plan-purchase slip', () => {
        expect(resolveUploadPermission(PLATFORM_SLIP_BUCKET, PLAN_PURCHASE_SLIP_FOLDER)).toBe('purchase_plan');
    });

    it('Rule D + E: lets any member upload their own avatar without a permission', () => {
        expect(resolveUploadPermission(AVATAR_BUCKET, AVATAR_FOLDER)).toBeUndefined();
    });

    it.each([
        ['secret-bucket', PLAN_PURCHASE_SLIP_FOLDER],
        [PLATFORM_SLIP_BUCKET, WORKSPACE_LOGO_FOLDER],
        [WORKSPACE_BUCKET, 'logos/ws-2'],
        [WORKSPACE_BUCKET, 'toString'],
        [WORKSPACE_BUCKET, ''],
    ])('Rule B: rejects an unknown bucket/folder pair %s/%j with StorageAccessDeniedError', (bucket, folder) => {
        expect(() => resolveUploadPermission(bucket, folder)).toThrow(StorageAccessDeniedError);
    });

    it('Rule D: maps every ALLOWED_STORAGE_FOLDERS entry to a permission or an explicit null', () => {
        const pairs = Object.entries(ALLOWED_STORAGE_FOLDERS).flatMap(([bucket, folders]) => folders.map((folder) => [bucket, folder]));
        expect(pairs.filter(([bucket, folder]) => {
            try {
                resolveUploadPermission(bucket, folder);
                return false;
            } catch {
                return true;
            }
        })).toEqual([]);
    });
});
