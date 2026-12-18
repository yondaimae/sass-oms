import {describe, it, expect} from 'vitest';
import {
    buildOwnership,
    scanCode,
    scanRepository,
    describeViolations,
} from './schemaOwnership';

// ห้ามข้าม domain ระดับข้อมูล — ดู docs/fix/architecture/phase1-boundary-rules-and-tooling.md (CLAUDE.md § Data Ownership)
const schema = (files: Record<string, string>) => buildOwnership(Object.entries(files).map(([name, content]) => ({name, content})));

const ROOMS = `model Room {
  id          String @id
  workSpaceId String
  workspace   WorkSpaces @relation(fields: [workSpaceId], references: [id])
  @@schema("rooms")
}`;
const TENANT = `model WorkSpaces {
  id       String @id
  tenantId String
  tenant   Tenant @relation(fields: [tenantId], references: [id])
  rooms    Room[]
  @@schema("tenant")
}
model Tenant {
  id         String @id
  workspaces WorkSpaces[]
  @@schema("tenant")
}`;

describe('schema ownership scanner', () => {
    it('Rule A: flags a new relation to another domain model in the Prisma schema', () => {
        const ownership = schema({rooms: ROOMS, tenant: TENANT});
        expect(ownership.violations).toEqual([
            {kind: 'relation', domain: 'rooms', key: 'rooms.Room.workspace -> tenant'},
        ]);
    });

    it('Rule A: allows models of the same domain, including tenant <-> WorkSpaces after phase 0', () => {
        const ownership = schema({tenant: TENANT});
        expect(ownership.violations).toEqual([]);
        expect(scanCode([{path: 'server/tenant/infrastructure/prisma/tenant.prisma.repository.ts',
            content: 'await this.client.workSpaces.findUnique({where: {id}, select: {tenant: {select: {status: true}}}});'}],
        ownership)).toEqual([]);
    });

    it('Rule A: flags a repository reading another domain model directly', () => {
        const ownership = schema({rooms: ROOMS, tenant: TENANT});
        const found = scanCode([{path: 'server/rooms/infrastructure/prisma/room.prisma.repository.ts',
            content: 'const ws = await this.client.workSpaces.findUnique({where: {id}});'}], ownership);
        expect(found).toEqual([{
            kind: 'model-access', domain: 'rooms',
            key: 'server/rooms/infrastructure/prisma/room.prisma.repository.ts -> WorkSpaces',
        }]);
    });

    it('Rule A: flags a join through a cross-domain relation', () => {
        const ownership = schema({rooms: ROOMS, tenant: TENANT});
        const found = scanCode([{path: 'server/rooms/infrastructure/prisma/room.prisma.repository.ts',
            content: 'await this.client.room.count({where: {workspace: {tenantId}, deletedAt: null}});'}], ownership);
        expect(found).toEqual([{
            kind: 'join', domain: 'rooms',
            key: 'server/rooms/infrastructure/prisma/room.prisma.repository.ts -> workspace',
        }]);
    });

    it('Rule A: does not count relation-field names outside infrastructure code (DTOs, UI)', () => {
        const ownership = schema({rooms: ROOMS, tenant: TENANT});
        expect(scanCode([{path: 'server/rooms/applications/dto/room.dto.ts', content: 'const x = {workspace: {name}};'}], ownership))
            .toEqual([]);
    });

    it('Rule D: describes each violation with its kind and location', () => {
        expect(describeViolations([{kind: 'model-access', domain: 'rooms', key: 'server/rooms/a.ts -> WorkSpaces'}]))
            .toEqual(['model-access server/rooms/a.ts -> WorkSpaces']);
    });

    // phase 6 — ไม่มี baseline แล้ว: การข้าม domain ระดับข้อมูลทุกจุดคือ fail ไม่มีไฟล์ยกเว้นให้เพิ่ม
    // ดู docs/fix/architecture/phase6-boundary-closeout.md
    it('Rule D: the codebase has no cross-domain data access at all', () => {
        expect(
            describeViolations(scanRepository()),
            'Cross-domain data access must go through the owning domain\'s Public Service (CLAUDE.md § Data Ownership).',
        ).toEqual([]);
    });
});
