import {describe, it, expect} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {findClientWorkspaceSources} from './billingWorkspaceSource';

// phase 5a — FK/connect ไป WorkSpaces ถูกถอด การันตีว่า workspace ของแถว billing ถูกต้องจึงเหลือที่ "workSpaceId มาจาก
// getAuthorizedActionContext() เสมอ ไม่มาจาก client" — test นี้คุมกติกานั้น ดู docs/fix/architecture/phase5a-billing-workspace-boundary.md
// B2 — catalog ไม่มี FK ไป WorkSpaces เช่นกัน (docs/feature/bakery/B2-products-attributes.md) จึงใช้กติกาเดียวกัน
// B4 — order ก็ไม่มี FK ไป WorkSpaces (docs/feature/bakery/B4-order-entry.md ข้อ 10)
const ACTION_DIRS = ['server/billing/infrastructure/actions', 'server/catalog/infrastructure/actions', 'server/order/infrastructure/actions'];

describe('findClientWorkspaceSources', () => {
    it('flags an action that does not authorize through getAuthorizedActionContext', () => {
        expect(findClientWorkspaceSources('a.action.ts', 'export const a = async () => {}'))
            .toEqual(['a.action.ts: does not call getAuthorizedActionContext']);
    });

    it('flags reading the workspace from the command', () => {
        const content = 'getAuthorizedActionContext(t); x.handle({id: command.workSpaceId}); y(command.filter.workSpaceId)';
        expect(findClientWorkspaceSources('a.action.ts', content)).toEqual([
            'a.action.ts: reads command.workSpaceId',
            'a.action.ts: reads command.filter.workSpaceId',
        ]);
    });

    it('flags a workspace placed before a spread, which the client could override', () => {
        const content = 'getAuthorizedActionContext(t); schema.parseAsync({workSpaceId, ...command})';
        expect(findClientWorkspaceSources('a.action.ts', content))
            .toEqual(['a.action.ts: puts workSpaceId before a spread']);
    });

    it('accepts the workspace placed after the spread', () => {
        const content = 'getAuthorizedActionContext(t); schema.parseAsync({...command, workSpaceId}); f({filter: {...command.filter, workSpaceId}})';
        expect(findClientWorkspaceSources('a.action.ts', content)).toEqual([]);
    });
});

describe('billing, catalog and order actions', () => {
    it.each(ACTION_DIRS)('Rule C: every action in %s takes workSpaceId from the authorized context, never from the command', (dir) => {
        const files = fs.readdirSync(dir).filter((f) => f.endsWith('.action.ts'));
        expect(files.length).toBeGreaterThan(0);
        const violations = files.flatMap((f) =>
            findClientWorkspaceSources(f, fs.readFileSync(path.join(dir, f), 'utf8')));
        expect(violations).toEqual([]);
    });
});
