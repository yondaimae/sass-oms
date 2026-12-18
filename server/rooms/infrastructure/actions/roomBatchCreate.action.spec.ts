import {describe, it, expect, vi, beforeEach} from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({revalidatePath: vi.fn()}));
const getAuthorizedActionContext = vi.fn();
vi.mock('@/server/share/libs/actionContext', () => ({
    getAuthorizedActionContext: (...args: unknown[]) => getAuthorizedActionContext(...args),
}));
const handle = vi.fn();
vi.mock('@/server/rooms/di/room.container', () => ({roomContainer: vi.fn(() => ({roomBatchCreateUseCase: {handle}}))}));

import {roomBatchCreateAction} from './roomBatchCreate.action';

// phase 2 — tenantId มาจาก request context เท่านั้น ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
describe('roomBatchCreateAction', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getAuthorizedActionContext.mockResolvedValue({ip: '1.1.1.1', userAgent: 'ua', workSpaceId: 'ws-1', actorId: 'actor-1', tenantId: 'tenant-1'});
        handle.mockResolvedValue({id: 'x', count: 0});
    });

    it('passes the tenantId of the request context into the command', async () => {
        await roomBatchCreateAction({buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 1}]}], priceTiers: [{baseRent: 3000, roomNumbers: ['101']}]} as never);
        expect(handle.mock.calls[0][0]).toMatchObject({workSpaceId: 'ws-1', tenantId: 'tenant-1'});
    });

    it('ignores a tenantId sent by the client', async () => {
        await roomBatchCreateAction({...{buildings: [{name: 'A', floors: [{floorNumber: 1, roomCount: 1}]}], priceTiers: [{baseRent: 3000, roomNumbers: ['101']}]}, tenantId: 'tenant-other'} as never);
        expect(handle.mock.calls[0][0].tenantId).toBe('tenant-1');
    });
});
