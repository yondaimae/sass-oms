import {describe, it, expect, vi, afterEach} from 'vitest';
import {announceActiveWorkspace, subscribeActiveWorkspace} from './activeWorkspaceChannel';

// ดู docs/fix/workspace/multi-tab-workspace-guard.md
describe('activeWorkspaceChannel', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('delivers an announced workspace to subscribers in other tabs', async () => {
        const received = vi.fn();
        const unsubscribe = subscribeActiveWorkspace(received);
        announceActiveWorkspace('ws-2');
        await vi.waitFor(() => expect(received).toHaveBeenCalledWith('ws-2'));
        unsubscribe();
    });

    it('does nothing when the browser has no BroadcastChannel', () => {
        vi.stubGlobal('BroadcastChannel', undefined);
        expect(() => announceActiveWorkspace('ws-2')).not.toThrow();
        expect(() => subscribeActiveWorkspace(vi.fn())()).not.toThrow();
    });
});
