import {expect} from 'vitest';

// phase 5a — แถว billing เก็บ workspace (และห้อง) เป็นคอลัมน์ของตัวเอง ไม่ผ่าน relation/connect ข้าม domain
// ดู docs/fix/architecture/phase5a-billing-workspace-boundary.md
export function expectPlainScope(
    data: Record<string, unknown>,
    scope: { workSpaceId?: string; workspaceId?: string; roomId?: string },
) {
    for (const [column, value] of Object.entries(scope)) {
        expect(data[column], column).toBe(value);
    }
    expect(data, 'no workspace relation').not.toHaveProperty('workspace');
    if (scope.roomId !== undefined) {
        expect(data, 'no room relation').not.toHaveProperty('room');
    }
}
