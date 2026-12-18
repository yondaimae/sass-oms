import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// entityId เป็น string ล้วน — sanitizer ใน logging.helper มองไม่เห็นว่าเป็นอีเมล จึงต้องตรวจที่ source
// และ log ทุกตัวต้องผ่าน helper (ที่ redact ให้) ไม่ใช่ logger.* ตรง ดู docs/fix/logger/pii-in-logs.md
const PII_ENTITY_ID = /entityId\s*:\s*[\w.?]*\.(email|firstName|lastName|phone)\b/;
const DIRECT_LOGGER_CALL = /\blogger\.(info|error|warn|debug)\s*\(/;

export function findLogPiiRisks(file: string, content: string): string[] {
    const risks: string[] = [];
    if (PII_ENTITY_ID.test(content)) risks.push(`${file}: uses personal data as entityId`);
    if (DIRECT_LOGGER_CALL.test(content)) risks.push(`${file}: calls the logger directly instead of the redacting helpers`);
    return risks;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir: string): string[] {
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

export function useCaseFiles(): { file: string; content: string }[] {
    return walk(path.join(ROOT, 'server'))
        .filter((file) => file.endsWith('.usecase.ts'))
        .map((file) => ({file: path.relative(ROOT, file), content: fs.readFileSync(file, 'utf8')}));
}
