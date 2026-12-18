import {describe, it, expect} from 'vitest';
import {findPesoSigns, PESO_SIGN, sourceFiles} from './currencySymbol';

describe('findPesoSigns', () => {
    it('reports the file and line of every peso sign', () => {
        expect(findPesoSigns('a.tsx', `ok\n<p>${PESO_SIGN}3,500</p>`)).toEqual(['a.tsx:2']);
    });

    it('ignores baht amounts', () => {
        expect(findPesoSigns('a.tsx', '<p>฿3,500</p>\n<p>3,500 บาท</p>')).toEqual([]);
    });
});

describe('currency symbol across the app', () => {
    it('Rule A: no file under app/, server/ or components/ contains the peso sign — money is always baht', () => {
        const files = sourceFiles();
        expect(files.length).toBeGreaterThan(0);
        expect(files.flatMap(({file, content}) => findPesoSigns(file, content))).toEqual([]);
    });
});
