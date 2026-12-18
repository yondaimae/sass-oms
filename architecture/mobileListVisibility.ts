import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// K16 — รายการที่ซ่อนตารางต่ำกว่า breakpoint (`hidden … sm:block`) ต้องมีรายการสำหรับจอเล็กที่ breakpoint เดียวกัน (`sm:hidden`)
// ไม่งั้นบนมือถือไม่เห็นแถวเลย ดู docs/fix/ui/mobile-list-rows-hidden.md
// ตรวจแบบ static บน source (string literal ทุกตัวในไฟล์ที่มี <Table) — ไม่ได้พิสูจน์การแสดงผลจริง ส่วนนั้นอยู่ใน
// e2e/settings/mobileListRows.e2e-spec.ts

const BREAKPOINTS = ['sm', 'md', 'lg'] as const;
type Breakpoint = typeof BREAKPOINTS[number];

// mobile view อยู่คนละไฟล์กับตาราง — ต้องประกอบคู่กันที่หน้าเดียวกัน (meter-record-page-client.tsx)
export const SPLIT_MOBILE_VIEWS: Record<string, string> = {
    'app/(dashboard)/(protected)/meter-record/components/MeterRecordTable.tsx':
        'app/(dashboard)/(protected)/meter-record/components/MeterMobileList.tsx',
};

const STRING_LITERAL = /"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g;

const classStrings = (content: string): string[][] =>
    [...content.matchAll(STRING_LITERAL)].map((m) => (m[1] ?? m[2] ?? m[3]).split(/\s+/).filter(Boolean));

// breakpoint ที่ไฟล์นี้ซ่อนอะไรสักอย่างไว้จนถึง breakpoint นั้น (`hidden` + `<bp>:block` ใน class string เดียวกัน)
export function hiddenUntilBreakpoints(content: string): Breakpoint[] {
    const tokens = classStrings(content);
    return BREAKPOINTS.filter((bp) => tokens.some((t) => t.includes('hidden') && t.includes(`${bp}:block`)));
}

export function hasMobileListFor(content: string, bp: Breakpoint): boolean {
    return classStrings(content).some((t) => t.includes(`${bp}:hidden`));
}

const hasTable = (content: string) => /<Table[\s>]/.test(content);

export function findMobileListViolations(file: string, content: string, partnerContent?: string): string[] {
    if (!hasTable(content)) return [];
    return hiddenUntilBreakpoints(content)
        .filter((bp) => !hasMobileListFor(content, bp) && !(partnerContent && hasMobileListFor(partnerContent, bp)))
        .map((bp) => `${file}: table is hidden below ${bp} ("hidden ${bp}:block") but nothing shows the rows there ("${bp}:hidden")`);
}

// skeleton ของหน้าที่ไม่มี mobile card (`hasMobileCards={false}`) แสดงตารางทุกขนาดจอ — หน้าจริงต้องไม่ซ่อนตารางบนมือถือ
export function findSkeletonMismatch(file: string, content: string): string[] {
    if (!/hasMobileCards=\{false\}/.test(content)) return [];
    return hiddenUntilBreakpoints(content).includes('sm')
        ? [`${file}: skeleton says no mobile cards but the page hides its table below sm`]
        : [];
}

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir: string): string[] {
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap((d) => {
        const full = path.join(dir, d.name);
        if (d.isDirectory()) return d.name === 'node_modules' ? [] : walk(full);
        return d.name.endsWith('.tsx') && !d.name.endsWith('.spec.tsx') ? [full] : [];
    });
}

export function uiFiles(): { file: string; content: string }[] {
    return ['app', 'components']
        .flatMap((dir) => walk(path.join(ROOT, dir)))
        .map((full) => ({file: path.relative(ROOT, full), content: fs.readFileSync(full, 'utf8')}));
}

export function readRepoFile(file: string): string | undefined {
    const full = path.join(ROOT, file);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : undefined;
}
