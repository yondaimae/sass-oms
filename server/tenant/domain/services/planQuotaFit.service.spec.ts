import {describe, it, expect} from 'vitest';
import {findQuotaOverages} from './planQuotaFit.service';

// BR-37 — docs/fix/business-rules/phase1-br-fixes.md
describe('findQuotaOverages()', () => {
    it('BR-37: reports every quota the current usage exceeds on the new plan, with how much is in use', () => {
        expect(findQuotaOverages({rooms: 18, workspaces: 2, users: 4}, {rooms: 10, workspaces: 1, users: 3})).toEqual([
            {feature: 'rooms', current: 18, limit: 10},
            {feature: 'workspaces', current: 2, limit: 1},
            {feature: 'users', current: 4, limit: 3},
        ]);
    });

    it('BR-37: usage exactly at the new quota fits (the customer does not have to reduce anything)', () => {
        expect(findQuotaOverages({rooms: 10, workspaces: 1, users: 3}, {rooms: 10, workspaces: 1, users: 3})).toEqual([]);
    });

    it('BR-37: an unlimited quota (null) never blocks', () => {
        expect(findQuotaOverages({rooms: 500, workspaces: 9, users: 40}, {rooms: null, workspaces: null, users: null})).toEqual([]);
    });

    it('BR-37: reports only the quota that is exceeded', () => {
        expect(findQuotaOverages({rooms: 5, workspaces: 1, users: 6}, {rooms: 10, workspaces: 1, users: 3}))
            .toEqual([{feature: 'users', current: 6, limit: 3}]);
    });
});
