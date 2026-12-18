// @vitest-environment jsdom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';

const push = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push})}));
vi.mock('next/link', () => ({default: ({href, children}: {href: string; children: React.ReactNode}) => <a href={href}>{children}</a>}));
vi.mock('@/hooks/signOutRequest', () => ({signOutPlatformAdmin: vi.fn()}));
vi.mock('sonner', () => ({toast: {success: vi.fn(), error: vi.fn()}}));

import {toast} from 'sonner';
import {signOutPlatformAdmin} from '@/hooks/signOutRequest';
import {AdminShell} from './admin-shell';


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

describe('AdminShell', () => {
    beforeEach(() => vi.clearAllMocks());
    afterEach(cleanup);

    it('renders the page content and the navigation to plan purchases', () => {
        render(<AdminShell><p>content</p></AdminShell>);
        expect(screen.getByText('content')).toBeInTheDocument();
        expect(screen.getByRole('link', {name: 'การซื้อแผน'})).toHaveAttribute('href', '/admin/plan-purchases');
    });

    it('signs out through the admin action (an admin has no membership) and loads /signin afresh', async () => {
        vi.mocked(signOutPlatformAdmin).mockResolvedValue(undefined);
        render(<AdminShell><p>content</p></AdminShell>);
        fireEvent.click(screen.getByRole('button', {name: /ออกจากระบบ/}));
        await waitFor(() => expect(locationReplace).toHaveBeenCalledWith('/signin?signedOut=1'));
    });

    it('stays on the page and shows an error when signing out fails', async () => {
        vi.mocked(signOutPlatformAdmin).mockResolvedValue({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'boom'});
        render(<AdminShell><p>content</p></AdminShell>);
        fireEvent.click(screen.getByRole('button', {name: /ออกจากระบบ/}));
        await waitFor(() => expect(toast.error).toHaveBeenCalled());
        expect(push).not.toHaveBeenCalled();
        expect(locationReplace).not.toHaveBeenCalled();
    });

    it('shows the app version with the short revision to platform admins', () => {
        render(<AdminShell appVersion={{label: 'v0.7.0', revision: '0165424'}}><p>content</p></AdminShell>);
        expect(screen.getByTestId('app-version')).toHaveTextContent('v0.7.0 (0165424)');
    });

    it('shows only the label when the build has no revision (dev)', () => {
        render(<AdminShell appVersion={{label: 'dev', revision: null}}><p>content</p></AdminShell>);
        expect(screen.getByTestId('app-version')).toHaveTextContent(/^dev$/);
    });
});
