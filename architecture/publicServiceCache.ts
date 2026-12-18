import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Public Service ห้ามห่อ cache — ผู้เรียกข้าม domain อาจใช้ค่าตัดสินใจ (guard) และ production มี 2 replica ที่ cache ไม่แชร์กัน
// ดู docs/fix/cache/a2-uncache-guard-reads.md
const CACHED_READER = /\bCached[A-Z]\w*/;

export function findCachedPublicServices(file: string, content: string): string[] {
    const match = content.match(CACHED_READER);
    return match ? [`${file}: wraps ${match[0]}`] : [];
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function publicContainerFiles(): { file: string; content: string }[] {
    const serverDir = path.join(ROOT, 'server');
    return fs.readdirSync(serverDir, {withFileTypes: true})
        .filter((d) => d.isDirectory() && fs.existsSync(path.join(serverDir, d.name, 'di')))
        .flatMap((d) => fs.readdirSync(path.join(serverDir, d.name, 'di'))
            .filter((f) => f.endsWith('Public.container.ts'))
            .map((f) => path.join(serverDir, d.name, 'di', f)))
        .map((file) => ({file: path.relative(ROOT, file), content: fs.readFileSync(file, 'utf8')}));
}
