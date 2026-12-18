import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// incident 2026-11-19 — production รัน 2 replica หลัง Caddy round_robin และ cache ของ Next เก็บแยกต่อ instance (updateTag ล้างได้แค่ตัวที่รับ
// request) → ลูกค้าติดหน้าตั้งค่าครั้งแรก, ฟอร์มแสดงค่าเก่าแล้วบันทึกทับ, เดือนรอบบิลเริ่มต้นผิด — cache ได้เฉพาะค่าที่ไม่มีทางเปลี่ยน
// ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md

// ไฟล์ → เหตุผลว่าทำไมค่าที่ cache ไม่มีทางเปลี่ยน (ต้องเขียนจริง — test fail ถ้าว่าง/สั้นเกินไป)
export const ALLOWED_IMMUTABLE_CACHES: Record<string, string> = {
    'server/tenant/infrastructure/prisma/workSpace.prisma.repository.ts':
        'findTenantIdById: a workspace never moves to another tenant — no code path updates WorkSpaces.tenantId after create, '
        + 'so a cached tenantId on any replica always equals the DB. Remove this cache before adding any workspace-transfer flow.',
};

const MIN_JUSTIFICATION_LENGTH = 40;

const CACHE_APIS: { label: string; pattern: RegExp }[] = [
    {label: 'unstable_cache', pattern: /\bunstable_cache\b/},
    {label: 'use cache', pattern: /(['"])use cache(?::[\w-]+)?\1/},
    {label: 'cacheTag', pattern: /\bcacheTag\s*\(/},
    {label: 'cacheLife', pattern: /\bcacheLife\s*\(/},
];

const TAG_INVALIDATIONS: { label: string; pattern: RegExp }[] = [
    {label: 'updateTag', pattern: /\bupdateTag\b/},
    {label: 'revalidateTag', pattern: /\brevalidateTag\b/},
];

const findApis = (file: string, content: string, apis: { label: string; pattern: RegExp }[]) =>
    apis.filter(({pattern}) => pattern.test(content)).map(({label}) => `${file}: ${label}`);

export function findMutableCaches(file: string, content: string): string[] {
    if (file in ALLOWED_IMMUTABLE_CACHES) return [];
    return findApis(file, content, CACHE_APIS);
}

export function findMissingJustifications(allowlist: Record<string, string>): string[] {
    return Object.entries(allowlist)
        .filter(([, justification]) => justification.trim().length < MIN_JUSTIFICATION_LENGTH)
        .map(([file]) => file);
}

// ไม่มี cache ที่ invalidate ด้วย tag เหลือแล้ว และการ invalidate ด้วย tag ใช้ไม่ได้ข้าม replica อยู่ดี
export function findTagInvalidations(file: string, content: string): string[] {
    return findApis(file, content, TAG_INVALIDATIONS);
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIRS = ['server', 'app', 'components', 'hooks'];
const SOURCE_FILE = /\.(ts|tsx)$/;
const TEST_FILE = /\.(spec|int-spec|e2e-spec|testing)\.tsx?$/;

function walk(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

export function appSourceFiles(): { file: string; content: string }[] {
    return SOURCE_DIRS
        .flatMap((dir) => walk(path.join(ROOT, dir)))
        .filter((file) => SOURCE_FILE.test(file) && !TEST_FILE.test(file))
        .map((file) => ({file: path.relative(ROOT, file), content: fs.readFileSync(file, 'utf8')}));
}
