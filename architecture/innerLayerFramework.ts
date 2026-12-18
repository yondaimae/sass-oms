import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// domain/applications ต้องไม่ผูกกับ Next.js — cache/revalidate อยู่ใน infrastructure (decorator) หรือ action
// ดู docs/fix/architecture/phase6-boundary-closeout.md
const NEXT_IMPORT = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]next\//;

export function findNextImports(file: string, content: string): string[] {
    return NEXT_IMPORT.test(content) ? [`${file}: imports from next/`] : [];
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

// ไฟล์ .ts ใต้ server/<domain>/domain และ server/<domain>/applications ที่ไม่ใช่ spec/test helper
export function innerLayerFiles(): { file: string; content: string }[] {
    const serverDir = path.join(ROOT, 'server');
    return fs.readdirSync(serverDir, {withFileTypes: true})
        .filter((d) => d.isDirectory())
        .flatMap((d) => ['domain', 'applications'].flatMap((layer) => walk(path.join(serverDir, d.name, layer))))
        .filter((file) => file.endsWith('.ts') && !/\.(spec|int-spec|testing)\.ts$/.test(file))
        .map((file) => ({file: path.relative(ROOT, file), content: fs.readFileSync(file, 'utf8')}));
}
