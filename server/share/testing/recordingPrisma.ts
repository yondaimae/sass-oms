import {vi} from 'vitest';

// test helper — PrismaClient ปลอมที่บันทึกทุก query (model/method/args) แล้วคืนผลว่างตามชนิด method ใช้ตรวจว่า
// repository ส่ง `where` อะไรไปจริงโดยไม่ต้อง mock ทีละ model ดู docs/fix/security/list-scope-and-membership-fallback.md
export interface RecordedQuery {
    model: string;
    method: string;
    args: {where?: unknown} | undefined;
}

const EMPTY_RESULT: Record<string, unknown> = {
    findMany: [],
    findFirst: null,
    findUnique: null,
    count: 0,
    aggregate: {_sum: {}, _count: 0},
    groupBy: [],
    updateMany: {count: 0},
};

export function makeRecordingPrisma() {
    const queries: RecordedQuery[] = [];
    const modelProxy = (model: string) => new Proxy({}, {
        get: (_target, method: string) => vi.fn(async (args?: {where?: unknown}) => {
            queries.push({model, method, args});
            return EMPTY_RESULT[method] ?? null;
        }),
    });
    const client = new Proxy({}, {
        get: (_target, prop: string) => {
            if (prop === '$transaction') {
                return async (arg: unknown) => typeof arg === 'function' ? arg(client) : Promise.all(arg as Promise<unknown>[]);
            }
            return modelProxy(prop);
        },
    });
    return {client, queries};
}

// true ถ้า where (ลึกกี่ชั้นก็ได้ รวม relation filter เช่น room.workSpaceId / cycle.workSpaceId) มี workSpaceId/workspaceId
// เท่ากับค่าที่คาดไว้
export function isScopedTo(where: unknown, workSpaceId: string): boolean {
    if (!where || typeof where !== 'object') return false;
    return Object.entries(where as Record<string, unknown>).some(([key, value]) =>
        ((key === 'workSpaceId' || key === 'workspaceId') && value === workSpaceId) || isScopedTo(value, workSpaceId),
    );
}
