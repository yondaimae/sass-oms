import {describe, it, expect} from 'vitest';
import fs from 'fs';
import path from 'path';
import {dayOfMonth, longDate, periodLabel, rangeLabel, shortWeekday} from './production-date';

// B7 รอบ 2 — hydration regression: ข้อความวันที่ต้องเหมือนกันทุก runtime (ไม่พึ่ง ICU ของ Node/Chrome)
describe('production-date', () => {
    it('วันสั้นครบ 7 วัน (2026-12-20 = อาทิตย์)', () => {
        const days = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'];
        expect(days.map(shortWeekday)).toEqual(['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']);
    });

    it('วันยาวครบ 7 วัน + เดือนยาวครบ 12 เดือน + ปี พ.ศ.', () => {
        expect(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']
            .map((iso) => longDate(iso).split(' ')[0])).toEqual(['วันอาทิตย์ที่', 'วันจันทร์ที่', 'วันอังคารที่', 'วันพุธที่', 'วันพฤหัสบดีที่', 'วันศุกร์ที่', 'วันเสาร์ที่']);
        const months = Array.from({length: 12}, (_, index) => longDate(`2026-${String(index + 1).padStart(2, '0')}-15`).split(' ')[2]);
        expect(months).toEqual(['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']);
        expect(longDate('2026-12-24')).toBe('วันพฤหัสบดีที่ 24 ธันวาคม 2569');
        expect(longDate('2027-01-01')).toBe('วันศุกร์ที่ 1 มกราคม 2570');
    });

    it('เดือนสั้นครบ 12 เดือน (ผ่านช่วงวันที่ 1 เดือน → ต้นเดือนถัดไป)', () => {
        const short = Array.from({length: 12}, (_, index) => {
            const month = String(index + 1).padStart(2, '0');
            return rangeLabel(`2026-${month}-10`, `2026-${month}-16`).split(' ')[1];
        });
        expect(short).toEqual(['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']);
    });

    it('ช่วงวันที่: เดือนเดียว · ข้ามเดือน · ข้ามปี', () => {
        expect(rangeLabel('2026-12-23', '2026-12-29')).toBe('23–29 ธ.ค. 2569');
        expect(rangeLabel('2026-11-28', '2026-12-04')).toBe('28 พ.ย. – 4 ธ.ค. 2569');
        expect(rangeLabel('2026-12-28', '2027-01-03')).toBe('28 ธ.ค. – 3 ม.ค. 2570');
    });

    // B8 — ป้ายช่วงของผลคำนวณ: วันเดียวแสดงวันที่เดียว (ไม่ใช่ "24–24")
    it('periodLabel: วันเดียว = วันที่เดียว · หลายวัน = rangeLabel', () => {
        expect(periodLabel('2026-12-24', '2026-12-24')).toBe('24 ธ.ค. 2569');
        expect(periodLabel('2027-01-01', '2027-01-01')).toBe('1 ม.ค. 2570');
        expect(periodLabel('2026-12-24', '2026-12-26')).toBe(rangeLabel('2026-12-24', '2026-12-26'));
        expect(periodLabel('2026-12-24', '2027-01-08')).toBe('24 ธ.ค. – 8 ม.ค. 2570');
    });

    it('เลขวัน', () => {
        expect(dayOfMonth('2026-12-05')).toBe(5);
    });

    it('ไฟล์นี้ไม่ใช้ Intl / toLocale* (ต้นเหตุ hydration mismatch)', () => {
        const source = fs.readFileSync(path.resolve(__dirname, 'production-date.ts'), 'utf8');
        expect(source).not.toMatch(/toLocale/);
        expect(source).not.toMatch(/Intl/);
    });
});
