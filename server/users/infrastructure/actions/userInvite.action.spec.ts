import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({revalidatePath: vi.fn()}));
const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));
const handle = vi.fn();
vi.mock('@/server/users/di/user.container', () => ({userContainer: vi.fn(() => ({userInviteUseCase: {handle}}))}));

import {userInviteAction} from './userInvite.action';

// phase 2 — tenantId มาจาก request context เท่านั้น ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
describe('userInviteAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'actor-1', tenantId: 'tenant-1'});
        handle.mockResolvedValue({id: 'x', count: 0});
    });

    it('passes the tenantId of the request context into the command', async () => {
        await userInviteAction({email: 'a@x.com', firstName: 'A', lastName: 'B', roleId: 'OPERATOR'} as never);
        expect(handle.mock.calls[0][0]).toMatchObject({workSpaceId: 'ws-1', tenantId: 'tenant-1'});
    });

    it('ignores a tenantId sent by the client', async () => {
        await userInviteAction({...{email: 'a@x.com', firstName: 'A', lastName: 'B', roleId: 'OPERATOR'}, tenantId: 'tenant-other'} as never);
        expect(handle.mock.calls[0][0].tenantId).toBe('tenant-1');
    });

    // docs/fix/users/add-member-from-other-tenant.md — อีเมลแจ้งบอกว่าใครเพิ่ม ต้องเป็นคนที่ login จริง ไม่ใช่ค่าที่ client ส่งมา
    it('passes the signed-in actor as the person who added the member, ignoring any value from the client', async () => {
        await userInviteAction({email: 'a@x.com', firstName: 'A', lastName: 'B', roleId: 'OPERATOR', actorProfileId: 'someone-else'} as never);
        expect(handle.mock.calls[0][0].actorProfileId).toBe('actor-1');
    });
});
