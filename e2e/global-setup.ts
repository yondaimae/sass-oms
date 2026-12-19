import {chromium, FullConfig, Page} from '@playwright/test';
import path from 'path';
import {fileURLToPath} from 'url';
import {config} from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_AUTH_FILE = path.join(__dirname, '.auth/user.json');
// platform admin ของ E2E ซื้อแผน (APP-18) — optional: ไม่มี E2E_ADMIN_* = ไม่ login และ spec ซื้อแผน skip
const ADMIN_AUTH_FILE = path.join(__dirname, '.auth/admin.json');

// global-setup runs in its own process — must load .env explicitly
config({path: path.join(__dirname, '../.env')});

// baseURL/storageState/ignoreHTTPSErrors มาจาก config ที่เรียก — dev (playwright.config.ts, http://localhost:3000) หรือ
// prod-like (playwright.prodlike.config.ts, https://localhost) ดู docs/ops/e2e-prodlike.md
let baseURL = 'http://localhost:3000';
let ignoreHTTPSErrors = false;

export default async function globalSetup(config: FullConfig) {
    const use = config.projects[0]?.use ?? {};
    baseURL = use.baseURL ?? baseURL;
    ignoreHTTPSErrors = use.ignoreHTTPSErrors ?? false;
    const AUTH_FILE = typeof use.storageState === 'string' ? use.storageState : DEFAULT_AUTH_FILE;

    const email = process.env.E2E_EMAIL;
    const password = process.env.E2E_PASSWORD;

    if (!email || !password) {
        throw new Error(
            'E2E_EMAIL and E2E_PASSWORD must be set in .env before running E2E tests.',
        );
    }

    // dev/local เท่านั้น — staging/prod/ไม่รู้จัก หยุดก่อนแตะ DB หรือเปิด browser แล้วคงแผน tenant E2E ให้ active ตลอด suite
    // ดู docs/fix/e2e/keep-e2e-tenant-plan-active.md
    const {assertE2eEnvironment, keepE2eTenantPlanActive} = await import('./support/e2eTenantPlan');
    const target = assertE2eEnvironment(path.join(__dirname, '..'));
    console.log(`✓ E2E database is ${target}`);
    console.log(`✓ E2E tenant plan ${await keepE2eTenantPlanActive()}`);

    const browser = await chromium.launch();
    const page = await browser.newPage({ignoreHTTPSErrors});

    try {
        await page.goto(`${baseURL}/signin`);
        await page.waitForLoadState('networkidle');

        await page.fill('input[type="email"]', email);
        await page.fill('input[type="password"]', password);
        await page.click('button[type="submit"]');

        // wait for either a redirect (success) or a visible error toast (failure)
        await Promise.race([
            page.waitForURL((url) => !url.pathname.includes('signin'), {timeout: 20000}),
            page.locator('[data-sonner-toast]').waitFor({state: 'visible', timeout: 20000}),
        ]);

        // if still on signin, login failed — grab visible error text
        if (page.url().includes('signin')) {
            const toastText = await page.locator('[data-sonner-toast]').textContent().catch(() => '(no toast)');
            await page.screenshot({path: path.join(__dirname, '../test-results/global-setup-failure.png')});
            throw new Error(
                `Login failed for E2E_EMAIL="${email}".\n` +
                `Error shown on page: "${toastText}"\n` +
                `Please verify the account exists in your Supabase project.\n` +
                `Screenshot: test-results/global-setup-failure.png`,
            );
        }

        await page.context().storageState({path: AUTH_FILE});
        console.log('✓ E2E auth saved to', AUTH_FILE);
    } catch (err) {
        await page.screenshot({path: path.join(__dirname, '../test-results/global-setup-failure.png')});
        await browser.close();
        throw new Error(
            `Login failed for E2E_EMAIL="${email}". ` +
            `Screenshot: test-results/global-setup-failure.png\n` +
            String(err),
            {cause: err},
        );
    }

    try {
        await assertWorkspaceReady(page);
        console.log('✓ E2E workspace is past onboarding');
        // S2a — workspace "E2E Billing" ของ billing E2E ถูกเลิกใช้พร้อมหน้าบิลของหอ (docs/feature/bakery/S2a-remove-dorm-business-code.md)
    } finally {
        await browser.close();
    }

    await loginPlatformAdmin();
}

// แยก browser จาก owner — cookie คนละชุด; ล้มเหลว = โยน error (ตั้ง env ไว้แล้วแต่ login ไม่ได้ คือ setup ผิด ไม่ควรเงียบ)
async function loginPlatformAdmin() {
    const email = process.env.E2E_ADMIN_EMAIL;
    const password = process.env.E2E_ADMIN_PASSWORD;
    if (!email || !password) {
        console.log('- E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD not set — plan purchase E2E will be skipped');
        return;
    }

    const browser = await chromium.launch();
    const page = await browser.newPage({ignoreHTTPSErrors});
    try {
        await page.goto(`${baseURL}/signin`);
        await page.waitForLoadState('networkidle');
        await page.fill('input[type="email"]', email);
        await page.fill('input[type="password"]', password);
        await page.click('button[type="submit"]');
        await page.waitForURL((url) => !url.pathname.includes('signin'), {timeout: 20000});

        await page.goto(`${baseURL}/admin/plan-purchases`);
        await page.waitForLoadState('networkidle');
        if (!new URL(page.url()).pathname.startsWith('/admin')) {
            throw new Error('E2E_ADMIN_EMAIL is not a platform admin — run `pnpm exec tsx prisma/seed-platform-admin.ts <email>`');
        }
        await page.context().storageState({path: ADMIN_AUTH_FILE});
        console.log('✓ E2E admin auth saved to', ADMIN_AUTH_FILE);
    } catch (err) {
        await page.screenshot({path: path.join(__dirname, '../test-results/global-setup-admin-failure.png')});
        throw new Error(
            `Platform admin login failed for E2E_ADMIN_EMAIL="${email}". Screenshot: test-results/global-setup-admin-failure.png\n` + String(err),
            {cause: err},
        );
    } finally {
        await browser.close();
    }
}

// precondition — workspace ของบัญชี E2E ต้องผ่าน onboarding แล้ว ไม่งั้นทุก route ใน (protected) redirect ไป /settings และ
// spec จะ fail/skip กระจายทั้ง suite โดยไม่บอกสาเหตุ ดู docs/fix/e2e/onboarding-checklist-blocker.md
// S2a — หน้า /meter-record ถูกลบ (ตอบ 404 = ผ่านเงียบๆ ผิด) จึงใช้ /users ซึ่งเป็นหน้าใน (protected) ที่ยังอยู่แทน
async function assertWorkspaceReady(page: Page) {
    await page.goto(`${baseURL}/users`);
    await page.waitForLoadState('networkidle');
    const {pathname} = new URL(page.url());
    if (pathname.startsWith('/settings')) {
        throw new Error(
            'E2E workspace ยังตั้งค่าไม่ครบ (onboarding checklist) — รัน `pnpm exec tsx prisma/seed-e2e-workspace.ts` ก่อนรัน E2E อีกครั้ง',
        );
    }
    if (pathname.startsWith('/admin')) {
        throw new Error('E2E_EMAIL เป็น platform admin — ใช้บัญชี owner ของหอพักแทน');
    }
    // S2a L3 — /users ต้องใช้ view_user: role ไม่มีสิทธิ์ถูกพาไป /access-denied ซึ่งไม่ขึ้นต้น /settings — ต้องไม่ผ่านเงียบๆ
    if (pathname !== '/users') {
        throw new Error(`E2E precondition: เปิด /users แล้วไปจบที่ ${pathname} — บัญชี E2E ต้องเป็น OWNER (มี view_user) ของ workspace ที่ตั้งค่าครบแล้ว`);
    }
}
