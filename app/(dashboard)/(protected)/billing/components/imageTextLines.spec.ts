import {describe, expect, it} from 'vitest';
import {IMAGE_LINE_MAX_CHARS, imageTextLines} from './imageTextLines';

// K9-2 bug — รูปแชร์: html-to-image แช่ขนาดจากจอ ข้อความที่ browser ตัดบรรทัดเองในรูปจึงล้นกรอบ
// ตัดบรรทัดด้วยโค้ดแทน แต่ละบรรทัดไม่ตัดอีก (docs/keen/K9-2-RESULT.md)
const graphemes = (text: string) => text.match(/\P{M}\p{M}*/gu) ?? [];
const noSpace = (text: string) => text.replace(/\s+/g, '');

describe('imageTextLines', () => {
    it('keeps a name that fits on one line ("Test Skip")', () => {
        expect(imageTextLines('Test Skip')).toEqual(['Test Skip']);
    });

    it('keeps a name of exactly the limit on one line', () => {
        const name = 'ก'.repeat(IMAGE_LINE_MAX_CHARS);
        expect(imageTextLines(name)).toEqual([name]);
    });

    it('wraps a long name at spaces, every line within the limit', () => {
        const name = 'Sunshine Garden Residence Apartment Building Number Twelve';
        const lines = imageTextLines(name);

        expect(lines.length).toBeGreaterThan(1);
        expect(lines.join(' ')).toBe(name);
        for (const line of lines) expect(graphemes(line).length).toBeLessThanOrEqual(IMAGE_LINE_MAX_CHARS);
    });

    it('wraps a long Thai name with no spaces at word boundaries without splitting a vowel or tone mark from its letter', () => {
        const name = 'หอพักสุขใจแมนชั่นรามคำแหงซอยสิบสองติดมหาวิทยาลัย';
        const lines = imageTextLines(name);

        expect(lines.length).toBeGreaterThan(1);
        expect(lines.join('')).toBe(name);
        for (const line of lines) {
            expect(graphemes(line).length).toBeLessThanOrEqual(IMAGE_LINE_MAX_CHARS);
            expect(line).not.toMatch(/^\p{M}/u);
        }
    });

    it('hard-splits a single token longer than the limit', () => {
        const token = 'X'.repeat(IMAGE_LINE_MAX_CHARS * 2 + 3);
        const lines = imageTextLines(token);

        expect(noSpace(lines.join(''))).toBe(token);
        for (const line of lines) expect(line.length).toBeLessThanOrEqual(IMAGE_LINE_MAX_CHARS);
    });

    it('collapses extra whitespace and returns no empty lines', () => {
        expect(imageTextLines('  Test   Skip  ')).toEqual(['Test Skip']);
        expect(imageTextLines('   ')).toEqual([]);
    });
});
