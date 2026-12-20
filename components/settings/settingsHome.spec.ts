import {describe, it, expect} from 'vitest';
import {REQUIRED_SETTINGS_PAGES, nextRequiredSettingsHref, settingsHomeFor} from './settingsHome';

// S2a M1 — หน้าที่ร้านที่ตั้งค่าครบแล้วไปลง ต้องเปิดได้จริงตาม permission ของ role (ไม่งั้นติด /access-denied วนกลับ "/")
// docs/feature/bakery/S2a-remove-dorm-business-code.md
describe('settingsHomeFor', () => {
    it('Rule B: role ที่มี view_setting ไปหน้าข้อมูลร้าน', () => {
        expect(settingsHomeFor(['view_user', 'view_setting'])).toBe('/settings/information');
    });

    it('Rule B: role ที่ไม่มี view_setting ไปหน้าโปรไฟล์ (หน้าที่ไม่ต้องใช้ permission) ไม่ใช่หน้าที่จะถูกปฏิเสธ', () => {
        expect(settingsHomeFor(['view_user', 'change_setting'])).toBe('/settings/profile');
        expect(settingsHomeFor([])).toBe('/settings/profile');
    });
});

// B2 — รายการหน้าบังคับที่เดียว (ใช้ร่วม /settings · (protected)/layout · ForcedSetupChecklist) — docs/feature/bakery/B2-products-attributes.md
describe('nextRequiredSettingsHref', () => {
    const none = {hasWorkSpaceProfile: false, hasProduct: false, hasPackType: false, hasPaymentMethod: false, hasActivePaymentMethod: false};
    const owner = ['view_setting', 'view_product', 'view_pack_type'];

    it('ลำดับหน้าบังคับ: ข้อมูลร้าน → สินค้าและตัวเลือก → แพ็ก (สูตรไม่บังคับ)', () => {
        expect(REQUIRED_SETTINGS_PAGES.map((page) => [page.key, page.href, page.permission])).toEqual([
            ['hasWorkSpaceProfile', '/settings/information', 'view_setting'],
            ['hasProduct', '/settings/products', 'view_product'],
            ['hasPackType', '/settings/pack-types', 'view_pack_type'],
        ]);
    });

    it('Rule E: คืนหน้าบังคับแรกที่ยังไม่ครบ', () => {
        expect(nextRequiredSettingsHref(none, owner)).toBe('/settings/information');
        expect(nextRequiredSettingsHref({...none, hasWorkSpaceProfile: true}, owner)).toBe('/settings/products');
        expect(nextRequiredSettingsHref({...none, hasWorkSpaceProfile: true, hasProduct: true}, owner)).toBe('/settings/pack-types');
        expect(nextRequiredSettingsHref({...none, hasWorkSpaceProfile: true, hasProduct: true, hasPackType: true}, owner)).toBeNull();
    });

    it('ข้ามหน้าที่ role ไม่มีสิทธิ์เปิด (กัน access-denied วน)', () => {
        expect(nextRequiredSettingsHref(none, ['view_product'])).toBe('/settings/products');
        expect(nextRequiredSettingsHref({...none, hasWorkSpaceProfile: true}, ['view_setting'])).toBeNull();
        expect(nextRequiredSettingsHref(none, [])).toBeNull();
    });
});
