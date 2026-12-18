import {defineConfig} from 'vitest/config';
import path from 'path';
import {fileURLToPath} from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    test: {
        globals: true,
        environment: 'node',
        setupFiles: ['./vitest.setup.ts'],
        include: ['server/**/*.spec.ts', 'components/**/*.spec.ts', 'app/**/*.spec.ts', 'app/**/*.spec.tsx', 'components/**/*.spec.tsx', 'hooks/**/*.spec.ts', 'hooks/**/*.spec.tsx', 'eslint-rules/**/*.spec.ts', 'architecture/**/*.spec.ts', 'scripts/**/*.spec.ts', 'e2e/**/*.spec.ts', 'prisma/**/*.spec.ts', 'flows/**/*.spec.ts'],
        coverage: {provider: 'v8', reporter: ['text', 'html']},
    },
    resolve: {
        alias: {'@': path.resolve(__dirname, '.')},
    },
});
