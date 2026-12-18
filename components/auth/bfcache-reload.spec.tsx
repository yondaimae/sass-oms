// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {render} from '@testing-library/react';
import {BfcacheReload} from './bfcache-reload';

// browser ที่ยัง restore หน้า no-store จาก back/forward cache (เช่น Safari บางรุ่น) — โหลดใหม่ให้ server/proxy ตัดสินว่ายัง login อยู่ไหม
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
const firePageShow = (persisted: boolean) => {
    const event = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(event, 'persisted', {value: persisted});
    window.dispatchEvent(event);
};

describe('BfcacheReload', () => {
    const reload = vi.fn();
    const originalLocation = window.location;

    beforeEach(() => {
        reload.mockClear();
        Object.defineProperty(window, 'location', {configurable: true, value: {...originalLocation, reload}});
    });
    afterEach(() => {
        Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
    });

    it('Rule F: reloads a page the browser restored from the back/forward cache', () => {
        render(<BfcacheReload/>);
        firePageShow(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does not reload on a normal page load', () => {
        render(<BfcacheReload/>);
        firePageShow(false);
        expect(reload).not.toHaveBeenCalled();
    });
});
