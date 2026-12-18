import {describe, it, expect} from 'vitest';
import {extendOnReject, isOrderExpired, orderExpiresAt, PLAN_ORDER_TTL_DAYS} from './planPurchaseOrder.service';

// APP-18 — ใบสั่งซื้อแผน (docs/feature/launch/phase1-sales-launch.md § 3)
const DAY = 24 * 60 * 60 * 1000;
const issuedAt = new Date('2026-10-20T03:00:00.000Z');

describe('planPurchaseOrder.service', () => {
    it('an order expires PLAN_ORDER_TTL_DAYS (3) days after it is issued', () => {
        expect(PLAN_ORDER_TTL_DAYS).toBe(3);
        expect(orderExpiresAt(issuedAt)).toEqual(new Date(issuedAt.getTime() + 3 * DAY));
    });

    it('only an AWAITING_PAYMENT order past its expiry counts as expired', () => {
        const expiresAt = orderExpiresAt(issuedAt);
        const after = new Date(expiresAt.getTime() + 1);
        expect(isOrderExpired({status: 'AWAITING_PAYMENT', expiresAt}, after)).toBe(true);
        expect(isOrderExpired({status: 'AWAITING_PAYMENT', expiresAt}, new Date(expiresAt.getTime() - 1))).toBe(false);
        expect(isOrderExpired({status: 'AWAITING_PAYMENT', expiresAt}, expiresAt)).toBe(true);
        // แนบสลิปแล้ว/ตัดสินแล้วไม่หมดอายุ — ใบรอตรวจไม่ควรหายเพราะแอดมินตรวจช้า
        expect(isOrderExpired({status: 'PENDING', expiresAt}, after)).toBe(false);
        expect(isOrderExpired({status: 'APPROVED', expiresAt}, after)).toBe(false);
        // แถวเก่าก่อนมีใบสั่งซื้อ (expiresAt null) ไม่หมดอายุ
        expect(isOrderExpired({status: 'AWAITING_PAYMENT', expiresAt: null}, after)).toBe(false);
    });

    it('D3: a rejected order gets at least 3 more days from now to re-attach a slip', () => {
        const now = new Date('2026-10-30T00:00:00.000Z');
        // ใบหมดอายุไปแล้ว → นับใหม่จากตอนนี้
        expect(extendOnReject(new Date('2026-10-23T00:00:00.000Z'), now)).toEqual(new Date(now.getTime() + 3 * DAY));
        // ใบยังเหลือนานกว่า 3 วัน → คงวันเดิม (ไม่ลดวันให้ลูกค้า)
        const later = new Date('2026-11-05T00:00:00.000Z');
        expect(extendOnReject(later, now)).toEqual(later);
        // แถวเก่าไม่มีวันหมดอายุ → นับจากตอนนี้
        expect(extendOnReject(null, now)).toEqual(new Date(now.getTime() + 3 * DAY));
    });
});
