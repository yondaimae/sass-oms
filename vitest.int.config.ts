import {defineConfig} from 'vitest/config';
import path from 'path';
import {fileURLToPath} from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    test: {
        globals: true,
        environment: 'node',
        include: ['server/**/*.int-spec.ts'],
        // DB dev อยู่ไกล (~250 ms ต่อรอบ) — test ที่ insert ต่อเนื่องหลายแถวใน transaction เกิน default 5 วินาทีของ Vitest ได้
        // (transaction เองตั้ง timeout 30 วินาทีใน inRolledBackTransaction อยู่แล้ว) ดู docs/fix/security/g6-unexpected-error-message.md
        testTimeout: 30000,
        coverage: {provider: 'v8', reporter: ['text', 'html']},
    },
    resolve: {
        alias: {'@': path.resolve(__dirname, '.')},
    },
});
