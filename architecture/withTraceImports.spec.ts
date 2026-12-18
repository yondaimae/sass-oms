import {describe, it, expect} from 'vitest';
import {readdirSync, readFileSync, statSync} from 'fs';
import path from 'path';

// withTrace.ts import 'next/navigation' (unstable_rethrow) ซึ่ง resolve ได้เฉพาะใน runtime ของ Next — โค้ดที่ถูกโหลดนอก Next ด้วย (Public Service,
// prisma.ts → script tsx, E2E global setup) ต้อง import trace context จาก traceContext.ts ที่ไม่มี import ของ Next
// ดู docs/fix/security/g6-unexpected-error-message.md
const root = path.resolve(__dirname, '..');
const DIRS = ['app', 'server', 'components', 'lib', 'hooks', 'prisma', 'scripts', 'e2e'];
const IMPORTS_WITH_TRACE = /from\s+['"](?:@\/server\/share\/libs|\.)\/withTrace['"]/;
const ALLOWED = [/\/infrastructure\/actions\//, /^server\/share\/libs\/cronRoute\.ts$/, /\.spec\.tsx?$/];

const sourceFiles = (dir: string): string[] => {
    const full = path.join(root, dir);
    try {
        statSync(full);
    } catch {
        return [];
    }
    return readdirSync(full, {recursive: true, encoding: 'utf8'})
        .filter((file) => /\.(ts|tsx)$/.test(file) && !file.includes('node_modules'))
        .map((file) => path.join(dir, file));
};

describe('withTrace stays inside the Next.js runtime', () => {
    it('only server actions and the cron route import withTrace.ts', () => {
        const offenders = DIRS.flatMap(sourceFiles)
            .filter((file) => !ALLOWED.some((pattern) => pattern.test(file)))
            .filter((file) => IMPORTS_WITH_TRACE.test(readFileSync(path.join(root, file), 'utf8')));
        expect(offenders).toEqual([]);
    });

    it('traceContext.ts does not import Next.js', () => {
        const source = readFileSync(path.join(root, 'server/share/libs/traceContext.ts'), 'utf8');
        expect(source).not.toMatch(/from\s+['"]next[/'"]/);
    });
});
