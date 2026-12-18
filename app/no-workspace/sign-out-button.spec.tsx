// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import {SignOutButton} from './sign-out-button';
import {signOutUser} from '@/hooks/signOutRequest';
import {toast} from 'sonner';

const push = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push, refresh: vi.fn()})}));
vi.mock('@/hooks/signOutRequest', () => ({signOutUser: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));
vi.mock('i18next', () => ({t: (key: string) => `t:${key}`}));

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});


// ออกจากระบบ = full-page navigation (ทิ้ง Router Cache) ไม่ใช่ router.push — docs/fix/cache/onboarding-checklist-stale-across-replicas.md
const locationReplace = vi.fn();
const originalLocation = window.location;
beforeEach(() => {
    locationReplace.mockClear();
    Object.defineProperty(window, 'location', {configurable: true, value: {...originalLocation, replace: locationReplace}});
});
afterEach(() => {
    Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
});

// docs/fix/auth/removed-member-signin.md — ทางออกเดียวของผู้ใช้ที่ไม่เหลือหอพัก
describe('SignOutButton (no-workspace page)', () => {
    it('signs the user out and returns to the sign-in page', async () => {
        vi.mocked(signOutUser).mockResolvedValueOnce(undefined);
        render(<SignOutButton/>);
        fireEvent.click(screen.getByRole('button', {name: /ออกจากระบบ/}));
        await waitFor(() => expect(locationReplace).toHaveBeenCalledWith('/signin?signedOut=1'));
        expect(signOutUser).toHaveBeenCalledTimes(1);
    });

    it('stays on the page and shows the error when sign-out fails (no silent redirect loop)', async () => {
        vi.mocked(signOutUser).mockResolvedValueOnce({success: false, code: 'error.auth.signOut', statusCode: 500, message: 'error.auth.signOut'});
        render(<SignOutButton/>);
        fireEvent.click(screen.getByRole('button', {name: /ออกจากระบบ/}));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('t:error.auth.signOut'));
        expect(push).not.toHaveBeenCalled();
        expect(locationReplace).not.toHaveBeenCalled();
    });
});
