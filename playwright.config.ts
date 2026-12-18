import {defineConfig, devices} from '@playwright/test';
import path from 'path';
import {fileURLToPath} from 'url';
import {config} from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_FILE = path.join(__dirname, 'e2e/.auth/user.json');
const SIGN_OUT_SPEC = '**/signOutBack.e2e-spec.ts';

// load .env so E2E_EMAIL / E2E_PASSWORD are available to global-setup
config({path: path.join(__dirname, '.env')});

export default defineConfig({
    testDir: './e2e',
    testMatch: '**/*.e2e-spec.ts',
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    workers: 1,
    reporter: 'list',
    globalSetup: './e2e/global-setup.ts',
    use: {
        baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
        storageState: AUTH_FILE,
        trace: 'on-first-retry',
        actionTimeout: 15000,
    },
    projects: [
        // e2e/prodlike/ ต้องการ 2 replica หลัง Caddy — รันด้วย `make e2e-prodlike` เท่านั้น (docs/ops/e2e-prodlike.md)
        {name: 'chromium', use: {...devices['Desktop Chrome']}, testIgnore: [SIGN_OUT_SPEC, '**/prodlike/**']},
        // sign out จริง revoke session ร่วม (scope global) — รันหลัง project อื่นทั้งหมด (เฉพาะ spec นี้: --project signout --no-deps)
        // ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
        {name: 'signout', use: {...devices['Desktop Chrome']}, testMatch: SIGN_OUT_SPEC, dependencies: ['chromium']},
    ],
    webServer: {
        command: 'pnpm dev',
        url: 'http://localhost:3000',
        reuseExistingServer: true,
        timeout: 120000,
    },
});
