import {describe, it, expect} from 'vitest';
import {settingsHomeFor} from './settingsHome';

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
