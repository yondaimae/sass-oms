import {describe, it, expect} from 'vitest';
import {createLineFilter} from './outputFilter';

// docs/feature/ops/data-script-runner.md Rule F
describe('createLineFilter()', () => {
    it('Rule F: drops prisma:query lines and keeps every other line, including ones split across chunks', () => {
        const out: string[] = [];
        const filter = createLineFilter((text) => out.push(text));
        filter.push('prisma:query SELECT 1\nBasic: 120 -> ');
        filter.push('99\nprisma:qu');
        filter.push('ery UPDATE "Plan"\nprisma:warn slow\n');
        filter.push('no newline at end');
        filter.end();
        expect(out.join('')).toBe('Basic: 120 -> 99\nprisma:warn slow\nno newline at end');
    });
});
