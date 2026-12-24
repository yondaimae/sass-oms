import {describe, it, expect} from 'vitest';
import fs from 'fs';
import path from 'path';
import {stripComments} from './wording';

// B1 Rule E — หน้าที่ร้านขนมใช้ทุกวันต้องพูดถึง "ร้าน" ไม่ใช่หอพัก และใช้ชื่อแอป Bakery
// docs/feature/bakery/B1-skeleton-login-shop-settings.md ข้อ D
// ไม่รวมหน้าที่อยู่ใน backlog (แผนราคา · /help · /workspaces · อีเมล · notification · platform admin · หน้านโยบาย)
// และ components/tour/tour-provider.tsx (key localStorage "dorm.tour.progress" ผู้ใช้ไม่เห็น — เปลี่ยนแล้ว progress หาย)
const ROOT = path.resolve(__dirname, '..');
const read = (file: string) => stripComments(fs.readFileSync(path.join(ROOT, file), 'utf8'));

const SHOP_DAILY_FILES = [
    // ล็อกอิน / ลืมรหัส / ตั้งรหัสใหม่ (ลิงก์เชิญพนักงานก็มาที่หน้านี้)
    'app/layout.tsx',
    'app/signin/page.tsx',
    'app/forgot-password/page.tsx',
    'app/reset-password/[token]/page.tsx',
    // โครงหน้าหลังบ้าน
    'app/(dashboard)/layout.tsx',
    'app/(dashboard)/(protected)/layout.tsx',
    'app/(dashboard)/(protected)/page.tsx',
    'components/dashboard/sidebar.tsx',
    'components/dashboard/top-bar.tsx',
    'components/dashboard/workspace-tab-guard.tsx',
    // ตั้งค่าร้าน · โปรไฟล์ · เจ้าหน้าที่
    'app/(dashboard)/settings/page.tsx',
    'app/(dashboard)/settings/information/page.tsx',
    'app/(dashboard)/settings/(account)/profile/page.tsx',
    'app/(dashboard)/settings/(account)/security/page.tsx',
    'components/workspace/profileForm.tsx',
    'components/settings/settingsHome.ts',
    'components/settings/onboarding-shell.tsx',
    'components/settings/onboarding-complete-redirect.tsx',
    'components/settings/forced-setup-checklist.tsx',
    'app/(dashboard)/(protected)/users/users-page-client.tsx',
    // B2 — สินค้าและตัวเลือก
    'app/(dashboard)/settings/products/page.tsx',
    'app/(dashboard)/settings/products/products-page-client.tsx',
    'components/catalog/product-card.tsx',
    'components/catalog/catalog-name-dialog.tsx',
    'messages/locales/th/content/productPage.ts',
    'messages/locales/th/error/catalog.ts',
    // B3 — แพ็ก + สูตร
    'app/(dashboard)/settings/pack-types/page.tsx',
    'app/(dashboard)/settings/pack-types/pack-types-page-client.tsx',
    'app/(dashboard)/settings/presets/page.tsx',
    'app/(dashboard)/settings/presets/presets-page-client.tsx',
    'components/catalog/pack-type-dialog.tsx',
    'components/catalog/preset-card.tsx',
    'components/catalog/preset-editor-dialog.tsx',
    'components/catalog/preset-problems.ts',
    'messages/locales/th/content/packTypePage.ts',
    'messages/locales/th/content/presetPage.ts',
    // ทางออกเมื่อไม่มีสิทธิ์ / ไม่มีร้าน
    'app/access-denied/page.tsx',
    'app/no-workspace/page.tsx',
    'app/no-workspace/sign-out-button.tsx',
    // ข้อความ error ที่หน้าพวกนี้แสดง
    'messages/locales/th/error/auth.ts',
    'messages/locales/th/error/user.ts',
    'messages/locales/th/error/workSpaces.ts',
    // B4 — กรอกออเดอร์
    'app/(dashboard)/(protected)/order-page-client.tsx',
    'components/order/order-form.tsx',
    'components/order/order-card.tsx',
    'components/order/order-confirm-dialog.tsx',
    'components/order/orderFormValues.ts',
    'messages/locales/th/content/orderEntryPage.ts',
    'messages/locales/th/error/order.ts',
    // B5 — แท็บ "ทำ"
    'app/(dashboard)/(protected)/production/page.tsx',
    'app/(dashboard)/(protected)/production/production-page-client.tsx',
    'components/production/production-summary.tsx',
    'messages/locales/th/content/productionPage.ts',
    // B8 — คำนวณยอดตามช่วงวันส่ง
    'components/production/production-range-calculator.tsx',
    'components/production/production-breakdown.tsx',
    // B6 — แท็บ "แพ็ก"
    'app/(dashboard)/(protected)/packing/page.tsx',
    'app/(dashboard)/(protected)/packing/packing-page-client.tsx',
    'components/packing/packing-card.tsx',
    'components/order/order-lines.tsx',
    'messages/locales/th/content/packingPage.ts',
];

// "หอ" แต่ไม่ใช่ "หอม" (คำที่ร้านขนมใช้ได้ เช่น หอมมะลิ)
const DORM_WORDS = /หอ(?!ม)|ห้องพัก|dorm/i;

describe('shop wording (B1 Rule E)', () => {
    it.each(SHOP_DAILY_FILES)('หน้าที่ร้านใช้ทุกวันไม่มีคำว่า หอ / หอพัก / ห้องพัก / Dorm: %s', (file) => {
        const source = read(file);
        const hit = DORM_WORDS.exec(source);
        expect(hit, hit ? `"${source.slice(Math.max(0, hit.index - 30), hit.index + 30)}"` : '').toBeNull();
    });

    it('ชื่อแอปในแท็บ browser มาจาก PRODUCT.name', () => {
        expect(read('app/layout.tsx')).toMatch(/PRODUCT\.name/);
    });
});
