import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// เงินทั้งระบบเป็นบาท (฿ / "บาท") — สัญลักษณ์เปโซ (U+20B1) หลงมาจาก mock เดิมและเคยโผล่ในหน้าห้องพักจริง
// เขียนเป็น escape เพื่อให้ไฟล์นี้เองไม่มีตัวอักษรนั้น
export const PESO_SIGN = '\u20B1';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCANNED_DIRS = ['app', 'server', 'components'];
const TEXT_FILE = /\.(ts|tsx|js|jsx|mjs|cjs|html|css|json|md)$/;

export function findPesoSigns(file: string, content: string): string[] {
    return content.split('\n').flatMap((line, i) => (line.includes(PESO_SIGN) ? [`${file}:${i + 1}`] : []));
}

function walk(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? walk(full) : [full];
    });
}

// ทุกไฟล์ข้อความใต้ app/, server/, components/ — รวม spec ด้วย (spec ที่ต้องอ้างถึงให้ใช้ PESO_SIGN)
export function sourceFiles(): { file: string; content: string }[] {
    return SCANNED_DIRS.flatMap((dir) => walk(path.join(ROOT, dir)))
        .filter((file) => TEXT_FILE.test(file))
        .map((file) => ({file: path.relative(ROOT, file), content: fs.readFileSync(file, 'utf8')}));
}
