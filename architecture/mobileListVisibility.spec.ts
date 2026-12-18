import {describe, it, expect} from 'vitest';
import {
    findMobileListViolations,
    findSkeletonMismatch,
    hasMobileListFor,
    readRepoFile,
    SPLIT_MOBILE_VIEWS,
    uiFiles,
} from './mobileListVisibility';

// K16 — docs/fix/ui/mobile-list-rows-hidden.md
const table = (wrapper: string, mobile = '') =>
    `${mobile ? `<div className="${mobile}">cards</div>` : ''}<div className="${wrapper}"><Table><TableBody/></Table></div>`;

describe('findMobileListViolations', () => {
    it('Rule E: flags a fixture with "hidden sm:block" around a Table and no "sm:hidden"', () => {
        expect(findMobileListViolations('x/page.tsx', table('hidden overflow-x-auto sm:block'))).toHaveLength(1);
    });

    it('Rule E: accepts a fixture with a matching "sm:hidden" / "hidden sm:block" pair', () => {
        expect(findMobileListViolations('x/page.tsx', table('hidden overflow-x-auto sm:block', 'grid gap-3 sm:hidden'))).toEqual([]);
    });

    it('Rule E: accepts a fixture with a matching "md:hidden" / "hidden md:block" pair', () => {
        expect(findMobileListViolations('x/page.tsx', table('hidden md:block', 'space-y-3 md:hidden'))).toEqual([]);
    });

    it('Rule E: rejects a mismatched breakpoint pair ("sm:hidden" + "hidden md:block")', () => {
        expect(findMobileListViolations('x/page.tsx', table('hidden md:block', 'space-y-3 sm:hidden'))).toHaveLength(1);
    });

    it('Rule E: accepts a table shown at every width', () => {
        expect(findMobileListViolations('x/page.tsx', table('overflow-x-auto'))).toEqual([]);
    });

    it('Rule E: does not count "overflow-hidden" as hiding the table', () => {
        expect(findMobileListViolations('x/page.tsx', table('overflow-hidden rounded-lg sm:block'))).toEqual([]);
    });

    it('Rule E: accepts a split view whose mobile list lives in a partner file', () => {
        expect(findMobileListViolations('x/Table.tsx', table('hidden sm:block'), '<div className="grid sm:hidden"/>')).toEqual([]);
    });
});

describe('Mobile list visibility (repo)', () => {
    it('Rule E: every file that hides a table below a breakpoint also renders a list for that breakpoint', () => {
        const files = uiFiles();
        expect(files.length).toBeGreaterThan(0);
        const violations = files.flatMap(({file, content}) => {
            const partner = SPLIT_MOBILE_VIEWS[file];
            return findMobileListViolations(file, content, partner ? readRepoFile(partner) : undefined);
        });
        expect(violations).toEqual([]);
    });

    it('every SPLIT_MOBILE_VIEWS entry points at files that exist, and the mobile file has the matching "<bp>:hidden"', () => {
        for (const [tableFile, mobileFile] of Object.entries(SPLIT_MOBILE_VIEWS)) {
            const tableContent = readRepoFile(tableFile);
            const mobileContent = readRepoFile(mobileFile);
            expect(tableContent, tableFile).toBeDefined();
            expect(mobileContent, mobileFile).toBeDefined();
            expect(hasMobileListFor(mobileContent!, 'sm'), mobileFile).toBe(true);
        }
    });

    it('the settings skeletons agree with their pages', () => {
        expect(uiFiles().flatMap(({file, content}) => findSkeletonMismatch(file, content))).toEqual([]);
    });
});
