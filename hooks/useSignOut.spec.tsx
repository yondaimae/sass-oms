// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {act, renderHook} from '@testing-library/react';

const toastError = vi.fn();
vi.mock('sonner', () => ({toast: {error: (...args: unknown[]) => toastError(...args)}}));
vi.mock('i18next', () => ({t: (key: string) => key}));
const routerPush = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push: routerPush, replace: routerPush})}));

import {useSignOut} from './useSignOut';

// เครื่องใช้ร่วมกัน — หลังออกจากระบบต้องโหลดหน้าใหม่ทั้งหน้า (ทิ้ง Router Cache ของ Next ที่ถือข้อมูลหน้าเดิม) ไม่ใช่ router.push
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
describe('useSignOut', () => {
    const replace = vi.fn();
    const originalLocation = window.location;

    beforeEach(() => {
        vi.clearAllMocks();
        Object.defineProperty(window, 'location', {configurable: true, value: {...originalLocation, replace}});
    });
    afterEach(() => {
        Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
    });

    it('Rule F: after signing out, does a full-page navigation to the signed-out sign-in page', async () => {
        const action = vi.fn().mockResolvedValue(undefined);
        const {result} = renderHook(() => useSignOut(action));

        await act(() => result.current.signOut());

        expect(action).toHaveBeenCalledTimes(1);
        expect(replace).toHaveBeenCalledWith('/signin?signedOut=1');
        expect(routerPush).not.toHaveBeenCalled();
    });

    it('Rule F: stays on the page and shows the error when signing out failed', async () => {
        const action = vi.fn().mockResolvedValue({success: false, code: 'X', statusCode: 500, message: 'error.common'});
        const {result} = renderHook(() => useSignOut(action));

        await act(() => result.current.signOut());

        expect(replace).not.toHaveBeenCalled();
        expect(toastError).toHaveBeenCalledWith('error.common');
        expect(result.current.isSigningOut).toBe(false);
    });

    it('Rule F: stays on the page and shows a generic error when the action throws', async () => {
        const action = vi.fn().mockRejectedValue(new Error('network'));
        const {result} = renderHook(() => useSignOut(action));

        await act(() => result.current.signOut());

        expect(replace).not.toHaveBeenCalled();
        expect(toastError).toHaveBeenCalledTimes(1);
    });
});
