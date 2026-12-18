import {describe, it, expect, vi, beforeEach} from 'vitest';

const cacheCalls: { keyParts: unknown; options: unknown }[] = [];
vi.mock('next/cache', () => ({
    unstable_cache: (fn: (...args: unknown[]) => unknown, keyParts: unknown, options: unknown) => {
        cacheCalls.push({keyParts, options});
        return fn;
    },
}));

import {WorkSpacePrismaRepository} from './workSpace.prisma.repository';

// phase 2 — workspace ไม่เคยย้าย tenant จึง cache ค่าไว้ได้ยาว (authorization เรียกทุก request)
// ดู docs/fix/architecture/phase2-tenant-context-rooms-users.md
describe('WorkSpacePrismaRepository.findTenantIdById', () => {
    beforeEach(() => { cacheCalls.length = 0; });

    it('returns the tenantId of the workspace, cached per workspace', async () => {
        const client = {workSpaces: {findUnique: vi.fn().mockResolvedValue({tenantId: 'tenant-1'})}};

        const tenantId = await new WorkSpacePrismaRepository(client as never).findTenantIdById('ws-1');

        expect(tenantId).toBe('tenant-1');
        expect(client.workSpaces.findUnique).toHaveBeenCalledWith({where: {id: 'ws-1'}, select: {tenantId: true}});
        expect(cacheCalls[0]).toMatchObject({keyParts: ['workspace-tenant-ws-1'], options: {tags: ['workspace-tenant:ws-1']}});
    });

    it('returns null for an unknown workspace', async () => {
        const client = {workSpaces: {findUnique: vi.fn().mockResolvedValue(null)}};
        expect(await new WorkSpacePrismaRepository(client as never).findTenantIdById('ws-x')).toBeNull();
    });
});
