import {describe, it, expect} from 'vitest';
import {validateFileSize} from './helper';

const makeFile = (sizeBytes: number): File => {
    return {size: sizeBytes} as File;
};

describe('validateFileSize', () => {
    it('returns an error message when the file exceeds the max size', () => {
        const file = makeFile(3 * 1024 * 1024); // 3MB
        const result = validateFileSize(file, 2);
        expect(result).toBe('ขนาดไฟล์ต้องไม่เกิน 2MB');
    });

    it('returns null when the file is exactly at the max size', () => {
        const file = makeFile(2 * 1024 * 1024); // 2MB
        expect(validateFileSize(file, 2)).toBeNull();
    });

    it('returns null when the file is under the max size', () => {
        const file = makeFile(1 * 1024 * 1024); // 1MB
        expect(validateFileSize(file, 2)).toBeNull();
    });
});
