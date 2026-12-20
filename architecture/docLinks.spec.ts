import {describe, it, expect} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// D1 — docs/feature/bakery/D1-docs-cleanup.md
// ทุก path เอกสาร (docs/**/*.md) ที่ไฟล์ที่ track ไว้นอก docs/ อ้างถึง (โค้ด · CLAUDE.md · .github · Makefile · scripts)
// ต้องมีไฟล์อยู่จริง — กันลิงก์เสียเมื่อลบ/ย้ายเอกสาร
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOC_PATH = /docs\/[A-Za-z0-9_./-]+?\.md\b/g;

// fixture ของไฟล์นี้เองมี path ที่ไม่มีอยู่จริงโดยตั้งใจ
const SELF = 'architecture/docLinks.spec.ts';

function findDocReferences(content: string): string[] {
    return [...new Set(content.match(DOC_PATH) ?? [])];
}

function trackedFilesOutsideDocs(): string[] {
    return execFileSync('git', ['ls-files', '-z'], {cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024})
        .split('\0')
        .filter((file) => file && !file.startsWith('docs/') && file !== SELF)
        // ไฟล์ที่ลบใน working tree แล้วแต่ยังไม่ commit ไม่ได้อ้างอะไรอีก
        .filter((file) => fs.existsSync(path.join(ROOT, file)) && fs.statSync(path.join(ROOT, file)).isFile());
}

describe('findDocReferences', () => {
    it('picks every docs/**/*.md path once, ignoring surrounding punctuation', () => {
        const content = "// ดู `docs/fix/a/b-c.md` Rule A และ (docs/feature/x.md) · docs/fix/a/b-c.md";
        expect(findDocReferences(content)).toEqual(['docs/fix/a/b-c.md', 'docs/feature/x.md']);
    });

    it('ignores folder references and non-markdown files', () => {
        expect(findDocReferences('ดู docs/feature/billing/ และ docs/fix/a/shot.png')).toEqual([]);
    });
});

describe('doc links (D1)', () => {
    it('every docs/**/*.md path referenced outside docs/ exists', () => {
        const files = trackedFilesOutsideDocs();
        expect(files.length).toBeGreaterThan(0);
        const broken = files.flatMap((file) =>
            findDocReferences(fs.readFileSync(path.join(ROOT, file), 'utf8'))
                .filter((ref) => !fs.existsSync(path.join(ROOT, ref)))
                .map((ref) => `${file} → ${ref}`));
        expect(broken).toEqual([]);
    });
});
