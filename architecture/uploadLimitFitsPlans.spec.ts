import {describe, it, expect} from 'vitest';
import {MAX_UPLOADS_PER_WINDOW_BY_BUCKET} from '@/server/storage/domain/services/storageUploadLimit.service';
import {SLIP_BUCKET} from '@/server/share/constants/storageBuckets';
import {PAID_PLANS, REFERENCE_PLAN} from '@/prisma/planCatalog';

// เจ้าของหอยืนยันการชำระ (= อัปโหลดสลิปค่าเช่า 1 ใบต่อห้อง) ทั้งตึกในรอบเดียวตอนต้นเดือน — limit ต่อผู้ใช้ต่อชั่วโมงต้องพอสำหรับทุกห้องของแผน
// ใหญ่สุด 2 เท่า (เผื่อเปลี่ยนสลิปที่แนบผิด) เพิ่มแผนที่ห้องมากขึ้นแล้ว test นี้ล้ม = ทบทวน limit ก่อนลูกค้าเจอ
// FreeTrial ไม่จำกัดห้อง (ไม่มี row room_management) จึงไม่อยู่ในการเทียบ ดู docs/fix/billing/plan-purchase-slip-upload.md (Q1, Rule C)
describe('tenant-payment slip upload limit vs plan room caps', () => {
    it('Rule C: lets one user upload slips for every room of the largest plan at least twice within one window', () => {
        const largestRooms = Math.max(...PAID_PLANS.map((plan) => plan.rooms), REFERENCE_PLAN.rooms);
        expect(MAX_UPLOADS_PER_WINDOW_BY_BUCKET[SLIP_BUCKET]).toBeGreaterThanOrEqual(2 * largestRooms);
    });
});
