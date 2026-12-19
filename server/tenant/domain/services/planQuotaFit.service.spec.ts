import {describe, it, expect} from 'vitest';
import {findQuotaOverages} from './planQuotaFit.service';

// BR-37 — docs/fix/business-rules/phase1-br-fixes.md · S2a ตัด quota ห้องออก เหลือ workspace + ผู้ใช้
describe('findQuotaOverages()', () => {
    it('BR-37: reports every quota the current usage exceeds on the new plan, with how much is in use', () => {
        expect(findQuotaOverages({workspaces: 2, users: 4}, {workspaces: 1, users: 3})).toEqual([
            {feature: 'workspaces', current: 2, limit: 1},
            {feature: 'users', current: 4, limit: 3},
        ]);
    });

    it('BR-37: usage exactly at the new quota fits (the customer does not have to reduce anything)', () => {
        expect(findQuotaOverages({workspaces: 1, users: 3}, {workspaces: 1, users: 3})).toEqual([]);
    });

    it('BR-37: an unlimited quota (null) never blocks', () => {
        expect(findQuotaOverages({workspaces: 9, users: 40}, {workspaces: null, users: null})).toEqual([]);
    });

    it('BR-37: reports only the quota that is exceeded', () => {
        expect(findQuotaOverages({workspaces: 1, users: 6}, {workspaces: 1, users: 3}))
            .toEqual([{feature: 'users', current: 6, limit: 3}]);
    });

    it('Rule D: limit ผู้ใช้และ workspace ของแผนยังบังคับใช้ หลังตัด limit ห้องออก — ไม่มี feature "rooms" ในผลลัพธ์', () => {
        const usage = {workspaces: 3, users: 11, rooms: 500} as unknown as Parameters<typeof findQuotaOverages>[0];
        const limits = {workspaces: 2, users: 10, rooms: 10} as unknown as Parameters<typeof findQuotaOverages>[1];

        expect(findQuotaOverages(usage, limits).map((overage) => overage.feature)).toEqual(['workspaces', 'users']);
    });
});
