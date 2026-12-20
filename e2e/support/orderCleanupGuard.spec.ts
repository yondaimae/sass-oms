import {describe, it, expect} from 'vitest';
import {assertOrderCleanupTarget, REAL_SHOP_NAME} from './orderCleanupGuard';

// B4 — การล้างออเดอร์ของ e2e (hard delete) ต้องแตะเฉพาะ workspace ของบัญชี E2E — guard ไม่ผ่าน = โยน error ไม่ลบอะไร
const e2eWorkspace = {id: 'ws-e2e', name: 'E2E Shop', tenantId: 't-e2e', deletedAt: null};
const ok = {e2eEmail: 'e2e@example.com', profileFound: true, workspace: e2eWorkspace, otherMemberCount: 0};

describe('assertOrderCleanupTarget (B4 e2e cleanup guard)', () => {
    it('ลบเฉพาะออเดอร์ของ workspace E2E — คืน workspaceId ที่ resolve จาก E2E_EMAIL', () => {
        expect(assertOrderCleanupTarget(ok)).toBe('ws-e2e');
    });

    it('workspace ของร้านจริง → หยุดไม่ลบ', () => {
        expect(REAL_SHOP_NAME).toBe('ขนมบ้านใจฟู');
        expect(() => assertOrderCleanupTarget({...ok, workspace: {...e2eWorkspace, name: 'ขนมบ้านใจฟู'}})).toThrow(/ร้านจริง|real shop/);
        expect(() => assertOrderCleanupTarget({...ok, workspace: {...e2eWorkspace, name: '  ขนมบ้านใจฟู '}})).toThrow();
    });

    it('workspace ที่มีสมาชิกคนอื่น (เช่น เจ้าของร้าน) อยู่ใน tenant เดียวกัน → หยุดไม่ลบ', () => {
        expect(() => assertOrderCleanupTarget({...ok, otherMemberCount: 1})).toThrow();
    });

    // review H1 — allowlist: ลบได้เฉพาะ workspace ชื่อ "E2E Shop" ที่ seed-e2e-workspace ตั้ง
    it('ร้านจริงที่เปลี่ยนชื่อแล้ว (เช่น E2E_EMAIL ตั้งผิดเป็นอีเมลเจ้าของ ร้านยังไม่มีเจ้าหน้าที่) → หยุดไม่ลบ', () => {
        expect(() => assertOrderCleanupTarget({...ok, workspace: {...e2eWorkspace, name: 'ขนมบ้านใจฟู สาขา 1'}})).toThrow(/E2E Shop/);
        expect(() => assertOrderCleanupTarget({...ok, workspace: {...e2eWorkspace, name: 'Default'}})).toThrow();
    });

    it('หา E2E_EMAIL ไม่เจอ / ไม่ได้ตั้ง / ไม่มี workspace → หยุดไม่ลบ', () => {
        expect(() => assertOrderCleanupTarget({...ok, e2eEmail: undefined})).toThrow();
        expect(() => assertOrderCleanupTarget({...ok, profileFound: false})).toThrow();
        expect(() => assertOrderCleanupTarget({...ok, workspace: null})).toThrow();
        expect(() => assertOrderCleanupTarget({...ok, workspace: {...e2eWorkspace, deletedAt: new Date()}})).toThrow();
    });
});
