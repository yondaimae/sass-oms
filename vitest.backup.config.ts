import {defineConfig} from 'vitest/config';
import path from 'path';
import {fileURLToPath} from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// pnpm test:backup — ทดสอบ backup/restore กับ Postgres จริงใน Docker (ไม่อยู่ใน pnpm test เพราะต้องมี Docker)
// บังคับรันเมื่อแก้อะไรใน scripts/backup/ — ดู CLAUDE.md "Quality Gates" และ docs/ops/backup-restore.md
export default defineConfig({
    test: {
        globals: true,
        environment: 'node',
        include: ['scripts/**/*.docker-spec.ts'],
        testTimeout: 180_000,
        hookTimeout: 240_000,
        fileParallelism: false,
    },
    resolve: {
        alias: {'@': path.resolve(__dirname, '.')},
    },
});
