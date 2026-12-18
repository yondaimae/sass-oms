import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// ตรวจการข้าม domain ระดับข้อมูล (ที่ lint ddd-boundaries มองไม่เห็นเพราะ Prisma client เปิดทุก model ให้ทุก domain)
// ownership = 1 ไฟล์ใน prisma/schema/ ต่อ 1 domain ของโค้ด (server/<domain>/) — ดู CLAUDE.md § Data Ownership และ
// docs/fix/architecture/phase1-boundary-rules-and-tooling.md

export type ViolationKind = 'relation' | 'model-access' | 'join';

export interface Violation {
    kind: ViolationKind;
    domain: string;
    key: string;
}

export interface Ownership {
    modelDomain: Map<string, string>;
    // ชื่อ relation field ข้าม domain ของแต่ละ domain (ทั้งฝั่งที่ถือ FK และ back-relation) — ใช้หา join ในโค้ด
    crossRelationFields: Map<string, Set<string>>;
    violations: Violation[];
}

// ข้อยกเว้นเดียว (D2): logger เป็น cross-cutting infra — FK ของ actor ใน AuditLog ชี้ Profile ได้ แต่ห้าม join ผ่านมัน
const EXEMPT_RELATIONS = new Set(['logger.AuditLog.user', 'users.Profile.auditLogs']);

const MODEL_BLOCK = /^model (\w+) \{([\s\S]*?)^\}/gm;
const MODEL_ACCESS = /\b(?:client|tx|prisma)\.(\w+)\./g;

export function buildOwnership(files: { name: string; content: string }[]): Ownership {
    const modelDomain = new Map<string, string>();
    const bodies: { domain: string; model: string; body: string }[] = [];
    for (const file of files) {
        const domain = file.name.replace(/\.prisma$/, '');
        for (const [, model, body] of file.content.matchAll(MODEL_BLOCK)) {
            modelDomain.set(model, domain);
            bodies.push({domain, model, body});
        }
    }

    const crossRelationFields = new Map<string, Set<string>>();
    const violations: Violation[] = [];
    for (const {domain, model, body} of bodies) {
        for (const line of body.split('\n')) {
            const [field, rawType] = line.trim().split(/\s+/);
            const target = rawType?.replace(/[[\]?]/g, '');
            const targetDomain = target ? modelDomain.get(target) : undefined;
            if (!field || !targetDomain || targetDomain === domain) continue;
            if (EXEMPT_RELATIONS.has(`${domain}.${model}.${field}`)) continue;
            if (!crossRelationFields.has(domain)) crossRelationFields.set(domain, new Set());
            crossRelationFields.get(domain)!.add(field);
            if (line.includes('@relation(fields')) {
                violations.push({kind: 'relation', domain, key: `${domain}.${model}.${field} -> ${targetDomain}`});
            }
        }
    }
    return {modelDomain, crossRelationFields, violations};
}

// Prisma accessor = ชื่อ model ตัวแรกเป็นตัวเล็ก (WorkSpaces -> workSpaces, RolePermission -> rolePermission)
const accessorToModel = (modelDomain: Map<string, string>) =>
    new Map([...modelDomain.keys()].map((model) => [model[0].toLowerCase() + model.slice(1), model]));

export function scanCode(files: { path: string; content: string }[], ownership: Ownership): Violation[] {
    const models = accessorToModel(ownership.modelDomain);
    const violations: Violation[] = [];
    for (const file of files) {
        const domain = file.path.match(/^server\/([^/]+)\//)?.[1];
        if (!domain) continue;

        for (const [, accessor] of file.content.matchAll(MODEL_ACCESS)) {
            const model = models.get(accessor);
            if (model && ownership.modelDomain.get(model) !== domain) {
                violations.push({kind: 'model-access', domain, key: `${file.path} -> ${model}`});
            }
        }

        // join/connect ผ่าน relation ข้าม domain — ตรวจเฉพาะ infrastructure (ชื่อ field อย่าง `room` ใช้ใน DTO/UI ได้ตามปกติ)
        if (!file.path.includes('/infrastructure/')) continue;
        for (const field of ownership.crossRelationFields.get(domain) ?? []) {
            const count = file.content.match(new RegExp(`\\b${field}\\s*:\\s*\\{`, 'g'))?.length ?? 0;
            for (let i = 0; i < count; i++) violations.push({kind: 'join', domain, key: `${file.path} -> ${field}`});
        }
    }
    return violations;
}

// ไม่มี baseline แล้ว (phase 6) — ทุกการข้ามคือ fail รายการนี้ใช้เป็นข้อความบอกว่าข้ามที่ไหน
// ดู docs/fix/architecture/phase6-boundary-closeout.md
export function describeViolations(violations: Violation[]): string[] {
    return violations.map((v) => `${v.kind} ${v.key}`).sort();
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir: string): string[] {
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

export function scanRepository(): Violation[] {
    const schemaDir = path.join(ROOT, 'prisma/schema');
    const ownership = buildOwnership(fs.readdirSync(schemaDir)
        .filter((name) => name.endsWith('.prisma'))
        .map((name) => ({name, content: fs.readFileSync(path.join(schemaDir, name), 'utf8')})));
    const code = walk(path.join(ROOT, 'server'))
        .filter((file) => file.endsWith('.ts') && !/\.(int-)?spec\.ts$/.test(file) && !file.endsWith('-spec.ts'))
        .map((file) => ({path: path.relative(ROOT, file).split(path.sep).join('/'), content: fs.readFileSync(file, 'utf8')}));
    return [...ownership.violations, ...scanCode(code, ownership)];
}
