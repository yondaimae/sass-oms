import {defineConfig, devices} from '@playwright/test';
import path from 'path';
import {fileURLToPath} from 'url';
import {config} from 'dotenv';

// prod-like release gate — รันกับ stack 2 replica หลัง Caddy (docker-compose.yml + docker-compose.prodlike.yml) ที่ https://localhost
// ไม่เปิด `pnpm dev` — เริ่ม/หยุด stack ด้วย `make e2e-prodlike` ดู docs/ops/e2e-prodlike.md
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_FILE = path.join(__dirname, 'e2e/.auth/prodlike-user.json');
const SIGN_OUT_SPEC = '**/signOutBack.e2e-spec.ts';

config({path: path.join(__dirname, '.env')});

export default defineConfig({
    testDir: './e2e',
    fullyParallel: false,
    retries: 0,
    workers: 1,
    reporter: 'list',
    globalSetup: './e2e/global-setup.ts',
    use: {
        baseURL: process.env.E2E_PRODLIKE_BASE_URL ?? 'https://localhost',
        // Caddy ออก cert ภายในเครื่องให้ localhost
        ignoreHTTPSErrors: true,
        storageState: AUTH_FILE,
        trace: 'retain-on-failure',
        actionTimeout: 15000,
    },
    projects: [
        {name: 'prodlike', use: {...devices['Desktop Chrome']}, testMatch: 'prodlike/**/*.e2e-spec.ts'},
        // ซื้อแผนบน production build 2 replica — ลูกค้าจ่ายเงินไม่ได้ = launch blocker (ต้องมี E2E_ADMIN_* ไม่งั้น skip)
        // ดู docs/fix/billing/plan-purchase-slip-upload.md
        {name: 'plan-purchase', use: {...devices['Desktop Chrome']}, testMatch: 'plan-purchase/**/*.e2e-spec.ts'},
        // sign out จริง revoke session ร่วม — รันหลังสุด
        {name: 'signout', use: {...devices['Desktop Chrome']}, testMatch: SIGN_OUT_SPEC, dependencies: ['prodlike', 'plan-purchase']},
    ],
});
