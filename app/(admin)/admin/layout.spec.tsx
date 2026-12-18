// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';

vi.mock('next/navigation', () => ({
    notFound: vi.fn(() => {
        throw new Error('NEXT_NOT_FOUND');
    }),
}));
vi.mock('@/server/platformAdmin/infrastructure/actions/platformAdminCheck.action', () => ({
    platformAdminCheckAction: vi.fn(),
}));
vi.mock('@/components/admin/admin-shell', () => ({
    AdminShell: ({children, appVersion}: {children: React.ReactNode; appVersion?: {label: string}}) =>
        <div data-testid="admin-shell" data-app-version={appVersion?.label}>{children}</div>,
}));

import {notFound} from 'next/navigation';
import {platformAdminCheckAction} from '@/server/platformAdmin/infrastructure/actions/platformAdminCheck.action';
import AdminLayout from './layout';

describe('AdminLayout', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule G: renders the admin shell for a platform admin', async () => {
        vi.mocked(platformAdminCheckAction).mockResolvedValueOnce({ok: true});
        render(await AdminLayout({children: <p>content</p>}));
        expect(screen.getByTestId('admin-shell')).toBeInTheDocument();
        expect(screen.getByText('content')).toBeInTheDocument();
        expect(notFound).not.toHaveBeenCalled();
    });

    it('passes the running app version to the admin shell', async () => {
        vi.stubEnv('APP_VERSION', '0.7.0');
        vi.mocked(platformAdminCheckAction).mockResolvedValueOnce({ok: true});
        render(await AdminLayout({children: <p>content</p>}));
        expect(screen.getByTestId('admin-shell')).toHaveAttribute('data-app-version', 'v0.7.0');
        vi.unstubAllEnvs();
    });

    it('Rule G: 404s (does not reveal the page exists) for anyone who is not a platform admin, without rendering the children', async () => {
        vi.mocked(platformAdminCheckAction).mockResolvedValueOnce({
            success: false, code: 'error.platformAdmin.forbidden', statusCode: 403, message: 'forbidden',
        });
        await expect(AdminLayout({children: <p>secret</p>})).rejects.toThrow('NEXT_NOT_FOUND');
        expect(notFound).toHaveBeenCalled();
    });
});
