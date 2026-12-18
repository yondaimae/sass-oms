import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({cookies: vi.fn().mockResolvedValue({get: () => undefined})}));
vi.mock('@/server/share/libs/requestMeta', () => ({getRequestMeta: vi.fn().mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua'})}));
vi.mock('@/server/share/libs/supabase/server', () => ({getSupabaseServer: vi.fn().mockResolvedValue({})}));
const authorizedHelper = vi.fn();
vi.mock('@/server/auth/di/authorize.container', () => ({authorizedHelper: (...args: unknown[]) => authorizedHelper(...args)}));
const setAuditContext = vi.fn();
vi.mock('@/server/share/libs/traceContext', () => ({setAuditContext: (...args: unknown[]) => setAuditContext(...args)}));

import {getAuthorizedActionContext} from './actionContext';

// phase 2 — docs/fix/architecture/phase2-tenant-context-rooms-users.md
describe('getAuthorizedActionContext', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        authorizedHelper.mockResolvedValue({id: 'actor-1', workSpaceId: 'ws-1', roleId: 'OWNER', tenantId: 'tenant-1'});
    });

    it('Rule E: returns the tenantId of the active workspace with the rest of the request context', async () => {
        const ctx = await getAuthorizedActionContext('trace-1', 'view_room');
        expect(ctx).toMatchObject({ip: '1.1.1.1', userAgent: 'ua', actorId: 'actor-1', workSpaceId: 'ws-1', roleId: 'OWNER', tenantId: 'tenant-1'});
    });

    it('puts the tenantId into the audit context for tracing', async () => {
        await getAuthorizedActionContext('trace-1');
        expect(setAuditContext).toHaveBeenCalledWith({ip: '1.1.1.1', userAgent: 'ua', actorId: 'actor-1', workSpaceId: 'ws-1', tenantId: 'tenant-1'});
    });
});
