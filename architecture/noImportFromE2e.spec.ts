import {describe, it, expect} from 'vitest';
import {readdirSync, readFileSync, statSync} from 'fs';
import path from 'path';

// .dockerignore ตัด e2e/ ออกจาก image แต่ `next build` type-check ทุกไฟล์ .ts ตาม tsconfig — ไฟล์นอก e2e/ ที่ import จาก e2e/ ทำให้ build image ล้ม
// (เคยเกิดกับ prisma/seed-e2e-workspace.ts) ค่าที่ต้องใช้ร่วมให้วางนอก e2e/ เช่น prisma/e2eWorkspace.constants.ts
const root = path.resolve(__dirname, '..');
const DIRS = ['app', 'server', 'components', 'lib', 'hooks', 'prisma', 'scripts', 'architecture', 'eslint-rules', 'messages'];
const IMPORT_FROM_E2E = /from\s+['"](?:(?:\.\.\/)+|@\/)e2e\//;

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

describe('e2e/ is not part of the Docker image', () => {
    it('no file outside e2e/ imports from e2e/', () => {
        const offenders = DIRS.flatMap(sourceFiles)
            .filter((file) => IMPORT_FROM_E2E.test(readFileSync(path.join(root, file), 'utf8')));
        expect(offenders).toEqual([]);
    });
});
