// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen, fireEvent, act, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import {WorkspaceTabGuard} from './workspace-tab-guard';
import {activeWorkspaceIdAction} from '@/server/auth/infrastructure/actions/activeWorkspaceId.action';

// ดู docs/fix/workspace/multi-tab-workspace-guard.md
vi.mock('@/server/auth/infrastructure/actions/activeWorkspaceId.action', () => ({activeWorkspaceIdAction: vi.fn()}));

let announce: (workspaceId: string) => void = () => undefined;
vi.mock('./activeWorkspaceChannel', () => ({
    subscribeActiveWorkspace: (listener: (workspaceId: string) => void) => {
        announce = listener;
        return () => undefined;
    },
}));

const blocked = () => screen.queryByRole('alertdialog');
const becomeVisible = () => act(() => {
    Object.defineProperty(document, 'visibilityState', {value: 'visible', configurable: true});
    document.dispatchEvent(new Event('visibilitychange'));
});

describe('WorkspaceTabGuard', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(activeWorkspaceIdAction).mockResolvedValue({workSpaceId: 'ws-1'});
    });

    it('Rule A: blocks the page as soon as another tab switches to a different workspace', async () => {
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        expect(blocked()).not.toBeInTheDocument();
        act(() => announce('ws-2'));
        expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    });

    it('Rule B: blocks when the tab becomes visible and the server says another workspace is active', async () => {
        vi.mocked(activeWorkspaceIdAction).mockResolvedValueOnce({workSpaceId: 'ws-2'});
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        becomeVisible();
        expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    });

    it('Rule B: also checks when the window regains focus', async () => {
        vi.mocked(activeWorkspaceIdAction).mockResolvedValueOnce({workSpaceId: 'ws-2'});
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        act(() => window.dispatchEvent(new Event('focus')));
        expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    });

    it('Rule C: does not block when the active workspace is still the one shown', async () => {
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        act(() => announce('ws-1'));
        becomeVisible();
        await waitFor(() => expect(activeWorkspaceIdAction).toHaveBeenCalled());
        expect(blocked()).not.toBeInTheDocument();
    });

    it('Rule C: does not block when the check fails (network error)', async () => {
        vi.mocked(activeWorkspaceIdAction).mockRejectedValueOnce(new Error('offline'));
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        becomeVisible();
        await waitFor(() => expect(activeWorkspaceIdAction).toHaveBeenCalled());
        expect(blocked()).not.toBeInTheDocument();
    });

    it('Rule C: does not block on an error response (e.g. signed out — the proxy handles that)', async () => {
        vi.mocked(activeWorkspaceIdAction).mockResolvedValueOnce({success: false, code: 'X', statusCode: 401, message: 'x'});
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        becomeVisible();
        await waitFor(() => expect(activeWorkspaceIdAction).toHaveBeenCalled());
        expect(blocked()).not.toBeInTheDocument();
    });

    it('Rule D: offers only a reload, which reloads the page', async () => {
        const reload = vi.fn();
        Object.defineProperty(window, 'location', {value: {...window.location, reload}, configurable: true});
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        act(() => announce('ws-2'));
        const dialog = await screen.findByRole('alertdialog');
        const buttons = dialog.querySelectorAll('button');
        expect(buttons).toHaveLength(1);
        fireEvent.click(buttons[0]);
        expect(reload).toHaveBeenCalled();
    });

    it('Rule D: cannot be dismissed with Escape', async () => {
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        act(() => announce('ws-2'));
        const dialog = await screen.findByRole('alertdialog');
        fireEvent.keyDown(dialog, {key: 'Escape'});
        expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    it('Rule E: does not start a second check while one is in flight', async () => {
        let finish: (value: { workSpaceId: string }) => void = () => undefined;
        vi.mocked(activeWorkspaceIdAction).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
        render(<WorkspaceTabGuard workSpaceId="ws-1"/>);
        becomeVisible();
        act(() => window.dispatchEvent(new Event('focus')));
        expect(activeWorkspaceIdAction).toHaveBeenCalledTimes(1);
        await act(async () => finish({workSpaceId: 'ws-1'}));
    });
});
