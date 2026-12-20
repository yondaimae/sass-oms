import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// S2a — business ของหอ (ห้อง · มิเตอร์ · บิลค่าเช่า) ถูกลบจากโค้ด ไฟล์นี้กันไม่ให้กลับมา
// ดู docs/feature/bakery/S2a-remove-dorm-business-code.md (Rule E + Verification ข้อ 3)
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// route ของหอที่ต้องไม่มีอยู่แล้ว (ตอบ 404)
export const REMOVED_ROUTE_DIRS = [
    'app/(dashboard)/(protected)/rooms',
    'app/(dashboard)/(protected)/meter-record',
    'app/(dashboard)/(protected)/billing',
    'app/(dashboard)/settings/common-expenses',
    'app/(dashboard)/settings/utility-rates',
    'app/(dashboard)/settings/billing-config',
    'app/(dashboard)/settings/rooms',
    'app/(dashboard)/settings/room-subscription',
    'app/(dashboard)/settings/adjustment',
    'app/(dashboard)/settings/special-charge',
];

export const REMOVED_SOURCE_DIRS = [
    'server/rooms',
    'server/meter',
    'components/adjustment',
    'components/billing-config',
    'components/common-expense',
    'components/room-subscription',
    'components/rooms',
    'components/special-charge',
    'components/utility-setting',
];

// เป็น string ใน test fixture ของกติกา boundary เอง ไม่ใช่การ import จริง
export const DORM_PATH_FIXTURE_FILES = [
    'architecture/schemaOwnership.spec.ts',
    'eslint-rules/ddd-boundaries.spec.ts',
    'architecture/dormBusinessRemoved.ts',
    'architecture/dormBusinessRemoved.spec.ts',
];

const DORM_DOMAIN_PATH = /server\/(rooms|meter)\b/;
const SKIP_DIRS = new Set(['node_modules', '.next', 'generated', 'docs', '.git', 'playwright-report', 'test-results']);

function walk(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
        if (SKIP_DIRS.has(entry.name)) return [];
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

export function findDormDomainReferences(file: string, content: string): string[] {
    return content.split('\n').flatMap((line, index) =>
        DORM_DOMAIN_PATH.test(line) ? [`${file}:${index + 1}`] : []);
}

export function sourceFiles(): { file: string; content: string }[] {
    return walk(ROOT)
        .filter((file) => /\.(ts|tsx|mjs)$/.test(file))
        .map((file) => path.relative(ROOT, file))
        .filter((file) => !DORM_PATH_FIXTURE_FILES.includes(file))
        .map((file) => ({file, content: fs.readFileSync(path.join(ROOT, file), 'utf8')}));
}

export const existsInRepo = (relative: string) => fs.existsSync(path.join(ROOT, relative));

// S2b — schema ของหอถูกลบ: ไฟล์ schema ที่ต้องไม่มี, Postgres schema ที่ต้องไม่อยู่ใน datasource, และของที่ billing.prisma เหลือได้
// ดู docs/feature/bakery/S2b-schema-baseline-seed.md (Rule D)
export const REMOVED_SCHEMA_FILES = ['prisma/schema/rooms.prisma', 'prisma/schema/meter.prisma'];
export const REMOVED_POSTGRES_SCHEMAS = ['rooms', 'meter'];
export const BILLING_ALLOWED_MODELS = ['PaymentMethod'];
export const BILLING_ALLOWED_ENUMS = ['PaymentMethodType'];

export const readRepoFile = (relative: string) => fs.readFileSync(path.join(ROOT, relative), 'utf8');

export function datasourceSchemas(basePrisma: string): string[] {
    const match = basePrisma.match(/datasource\s+\w+\s*\{[\s\S]*?schemas\s*=\s*\[([^\]]*)\]/);
    if (!match) return [];
    return [...match[1].matchAll(/"([^"]+)"/g)].map(([, name]) => name);
}

export function declaredBlocks(schema: string, kind: 'model' | 'enum'): string[] {
    return [...schema.matchAll(new RegExp(`^${kind}\\s+(\\w+)\\s*\\{`, 'gm'))].map(([, name]) => name);
}
