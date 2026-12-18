// prod-like local profile = compose ของ prod + override ไฟล์นี้ไฟล์เดียว — override แก้ได้แค่ env ที่ปลอดภัยของ web-1/web-2 และเพิ่ม
// mail catcher ในเครื่อง (ไม่มีอีเมลจริง) ห้ามเปลี่ยน image/จำนวน replica/Caddy/Caddyfile — ไม่งั้น profile ไม่ใช่ prod อีกต่อไป
// ดู docs/feature/ops/prodlike-e2e-release-gate.md
export const OVERRIDE_FILE = 'docker-compose.prodlike.yml';

const WEB_SERVICES = ['web-1', 'web-2'];
const MAIL_CATCHER = 'mailpit';
const ALLOWED_WEB_KEYS = new Set(['environment', 'depends_on']);
// env ที่ override ได้ — ห้ามแตะ DB/Supabase/key: ใช้ค่าจาก .env ตัวเดียวกับที่ build image
const ALLOWED_WEB_ENV = new Set(['EXPOSE_REPLICA_HEADER', 'REPLICA_NAME', 'EMAIL_SERVER', 'EMAIL_PORT']);
const REQUIRED_WEB_ENV: Record<string, string> = {EMAIL_SERVER: MAIL_CATCHER, EMAIL_PORT: '1025'};

// ไฟล์ที่ประกอบเป็น production (VPS) — ห้ามเปิด header บอก replica ในไฟล์ใดเลย
export const PRODUCTION_DEPLOY_PATHS = ['docker-compose.yml', 'Dockerfile', 'deploy', '.github/workflows', 'next.config.ts'];

// อ่าน override แบบตามระดับการเยื้อง (ไฟล์ของเราเอง เขียนแบบ block style เสมอ) — services(2) / key ของ service(4) / env(6)
function parseOverride(content: string) {
    const services = new Map<string, { keys: string[]; env: Map<string, string> }>();
    const topLevel: string[] = [];
    let service: string | null = null;
    let key: string | null = null;
    for (const raw of content.split('\n')) {
        const line = raw.replace(/\s+#.*$/, '').replace(/^#.*$/, '');
        if (!line.trim()) continue;
        const indent = line.length - line.trimStart().length;
        const match = line.trim().match(/^([\w.-]+):\s*(.*)$/);
        if (indent === 0) {
            if (match) topLevel.push(match[1]);
            service = null;
        } else if (indent === 2 && match) {
            service = match[1];
            services.set(service, {keys: [], env: new Map()});
        } else if (indent === 4 && match && service) {
            key = match[1];
            services.get(service)!.keys.push(key);
        } else if (indent === 6 && match && service && key === 'environment') {
            services.get(service)!.env.set(match[1], match[2].replace(/^["']|["']$/g, ''));
        }
    }
    return {topLevel, services};
}

export function findOverrideViolations(content: string): string[] {
    const {topLevel, services} = parseOverride(content);
    const violations: string[] = [];
    for (const key of topLevel) {
        if (key !== 'services') violations.push(`top-level "${key}" is not allowed (only services)`);
    }
    for (const [name, {keys}] of services) {
        if (!WEB_SERVICES.includes(name) && name !== MAIL_CATCHER) {
            violations.push(`service "${name}" must not be overridden (caddy/cron/new services stay as in production)`);
        }
        if (WEB_SERVICES.includes(name)) {
            for (const key of keys) {
                if (!ALLOWED_WEB_KEYS.has(key)) violations.push(`${name}.${key} must not be overridden (only environment/depends_on)`);
            }
        }
    }
    for (const name of WEB_SERVICES) {
        const env = services.get(name)?.env ?? new Map<string, string>();
        for (const key of env.keys()) {
            if (!ALLOWED_WEB_ENV.has(key)) violations.push(`${name} environment ${key} must come from .env (not overridable)`);
        }
        for (const [key, value] of Object.entries(REQUIRED_WEB_ENV)) {
            if (env.get(key) !== value) violations.push(`${name} ${key} must be "${value}" (no real email from the prod-like profile)`);
        }
    }
    if (!services.has(MAIL_CATCHER)) violations.push(`service "${MAIL_CATCHER}" (local mail catcher) is missing — EMAIL_SERVER points at it`);
    return violations;
}

export function findReplicaHeaderInProduction(files: { file: string; content: string }[]): string[] {
    return files.filter(({content}) => content.includes('EXPOSE_REPLICA_HEADER')).map(({file}) => file);
}
