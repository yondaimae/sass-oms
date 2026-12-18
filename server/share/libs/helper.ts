import {ClassValue, clsx} from "clsx";
import {twMerge} from "tailwind-merge";

/**
 * Utility สำหรับจัดการ Error Details
 * ตรวจสอบ error และดึง message และ stack โดยรองรับกรณีที่ error ไม่ใช่ instanceof Error
 *
 * @param error ข้อมูล error ที่รับเข้ามา
 * @returns message และ stack ที่พร้อมสำหรับใช้งาน
 */
export function getErrorDetails(error: unknown): { message: string; stack: string } {
    const message = error instanceof Error ? error.message : 'Unknown error';
    const stack = error instanceof Error && error.stack ? error.stack : 'No stack trace available';
    return {message, stack};
}


/**
 * Formats a given date into a Thai date string with options for customization.
 *
 * Converts the given date input into a Thai-formatted string, with the year
 * adjusted to the Buddhist calendar (พ.ศ.). Options allow controlling the
 * display of abbreviated months and the inclusion of time.
 *
 * @param {Date|string|undefined|null} dateInput - The input date to be formatted.
 *                                                  Can be a Date object, a string representation of a date,
 *                                                  or undefined/null. If undefined or null, returns "-".
 * @param {Object} [opts] - Optional configuration for formatting.
 * @param {boolean} [opts.shortMonth=false] - Whether to use abbreviated month names
 *                                             (e.g., 'ม.ค.') instead of full names (e.g., 'มกราคม').
 * @param {boolean} [opts.showTime=false] - Whether to include the time (hours, minutes, seconds)
 *                                           in the output string.
 * @returns {string} - The formatted Thai date string. If `dateInput` is invalid or not provided,
 *                     returns a placeholder string "-".
 */
export const formatThaiDate = (dateInput: Date | string | undefined | null, opts?: {
                                   shortMonth?: boolean,
                                   showTime?: boolean
                               }
): string => {
    if (!dateInput) return '-';

    const shortMonth = opts?.shortMonth ?? false;
    const showTime = opts?.showTime ?? false;

    // แปลง input ให้เป็น Date
    const date = (dateInput instanceof Date) ? dateInput : new Date(dateInput);

    // ชื่อเดือน แบบเต็มและย่อ ภาษาไทย
    const monthsFull = [
        'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];
    const monthsShort = [
        'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
        'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'
    ];

    const day = date.getDate();
    const month = shortMonth
        ? monthsShort[date.getMonth()]
        : monthsFull[date.getMonth()];
    const year = date.getFullYear() + 543; // แปลง ค.ศ. เป็น พ.ศ.

    let result = `${day} ${month} ${year}`;

    if (showTime) {
        // เติมเลข 0 ข้างหน้าหากเป็นเลขตัวเดียว
        const pad = (n: number) => n.toString().padStart(2, '0');
        const hour = pad(date.getHours());
        const minute = pad(date.getMinutes());
        const second = pad(date.getSeconds());
        result += ` ${hour}:${minute}:${second}`;
    }

    return result;
}

/**
 * ฟังก์ชันสำหรับแทนที่ Dynamic Segments (เช่น :id) ด้วยค่าจริง
 * @param path - ตัวอย่าง: '/posts/:id' หรือ '/category/:slug/post/:id'
 * @param params - Object ที่เก็บค่า { id: '123' }
 */
export const generatePath = (
    path: string,
    params: Record<string, string | number>
): string => {
    return path.replace(/:(\w+)/g, (match, key) => {
        const value = params[key];
        if (value === undefined) {
            console.warn(`[generatePath]: Missing value for segment "${key}" in path "${path}"`);
            return match; // คืนค่า :key เดิมถ้าหาไม่เจอ
        }
        return String(value);
    });
};

/**
 * เช็คว่า pathname ตรงกับ pattern หรือไม่
 * @param pattern - '/posts/:id'
 * @param pathname - '/posts/123'
 */
export const isMatch = (pattern: string, pathname: string): boolean => {
    // เปลี่ยน :id เป็น regex [^/]+ (ตัวอักษรอะไรก็ได้ที่ไม่ใช่ /)
    const regexPattern = new RegExp(
        "^" + pattern.replace(/:[\w-]+/g, "[^/]+") + "$"
    );
    return regexPattern.test(pathname);
};


export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}

/**
 * ตรวจสอบขนาดไฟล์ที่ผู้ใช้เลือกอัปโหลด (ก่อนส่งเข้า storageUploadAction)
 * @returns error message ภาษาไทยถ้าไฟล์เกิน maxSizeMB, null ถ้าผ่าน
 */
export function validateFileSize(file: File, maxSizeMB: number): string | null {
    const maxSizeBytes = maxSizeMB * 1024 * 1024;
    if (file.size > maxSizeBytes) {
        return `ขนาดไฟล์ต้องไม่เกิน ${maxSizeMB}MB`;
    }
    return null;
}
