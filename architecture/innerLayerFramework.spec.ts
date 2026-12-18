import {describe, it, expect} from 'vitest';
import {findNextImports, innerLayerFiles} from './innerLayerFramework';

// phase 6 — unstable_cache 3 จุดเคยอยู่ใน orchestrator ได้เพราะไม่มีเครื่องมือจับ ดู docs/fix/architecture/phase6-boundary-closeout.md
describe('findNextImports', () => {
    it('flags a static import from next/', () => {
        expect(findNextImports('a.ts', 'import {unstable_cache} from "next/cache";')).toEqual(['a.ts: imports from next/']);
    });

    it('flags a dynamic import from next/', () => {
        expect(findNextImports('a.ts', "const m = await import('next/headers');")).toEqual(['a.ts: imports from next/']);
    });

    it('ignores other packages and comments mentioning next', () => {
        expect(findNextImports('a.ts', "import {z} from 'zod'; // next step\nconst nextMonth = 1;")).toEqual([]);
    });
});

describe('domain and application layers', () => {
    it('Rule C: no domain or application file imports from next/', () => {
        const files = innerLayerFiles();
        expect(files.length).toBeGreaterThan(0);
        expect(files.flatMap(({file, content}) => findNextImports(file, content))).toEqual([]);
    });
});
