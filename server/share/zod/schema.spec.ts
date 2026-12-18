import {describe, it, expect} from 'vitest';
import {z} from 'zod';
import {ClientListRequest, RequestListSchema} from './schema';

// ไม่ import filter schema ของ domain ใด (share ห้าม import domain ตาม ddd-boundaries) — ใช้ filter ตัวอย่างแทน
// ดู docs/fix/security/list-scope-and-membership-fallback.md
const ExampleListSchema = RequestListSchema(z.object({
    workSpaceId: z.string().min(1),
    roomId: z.string().optional(),
}));
type ExampleListCommand = z.infer<typeof ExampleListSchema>;

describe('RequestListSchema', () => {
    it('Rule A: rejects a list request without a filter so a query can never run unscoped', async () => {
        const result = await ExampleListSchema.safeParseAsync({skip: 0, take: 10});
        expect(result.success).toBe(false);
    });

    it('accepts a list request whose filter carries the workspace', async () => {
        const result = await ExampleListSchema.safeParseAsync({skip: 0, take: 10, filter: {workSpaceId: 'ws-1'}});
        expect(result.success).toBe(true);
    });

    // type-level — ตรวจโดย tsc --noEmit (tsconfig include spec ด้วย): ถ้า type กลับไปหลวม directive ที่ไม่ได้ใช้จะ fail
    it('types: a server-side list command must carry a filter', () => {
        // @ts-expect-error — filter เป็น required ฝั่ง server
        const command: ExampleListCommand = {skip: 0, take: 10};
        expect(command).toBeDefined();
    });

    it('types: a client list request cannot choose the workspace', () => {
        const withoutFilter: ClientListRequest<ExampleListCommand> = {skip: 0, take: 10};
        const withFilter: ClientListRequest<ExampleListCommand> = {skip: 0, take: 10, filter: {roomId: 'room-1'}};
        // @ts-expect-error — workSpaceId มาจาก session เท่านั้น
        const withWorkspace: ClientListRequest<ExampleListCommand> = {skip: 0, take: 10, filter: {workSpaceId: 'ws-2'}};
        expect([withoutFilter, withFilter, withWorkspace]).toHaveLength(3);
    });
});
