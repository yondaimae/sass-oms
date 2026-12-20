import {describe, it, expect} from 'vitest';
import {
    CatalogProductState,
    PresetPackState,
    presetBallTotal,
    presetProblemError,
    presetProblems,
} from './presetValidity.service';
import {
    PresetAttributeRequiredError,
    PresetBallCountMismatchError,
    PresetDuplicateItemError,
    PresetItemUnavailableError,
    PresetPackTypeUnavailableError,
} from '@/server/catalog/domain/errors/catalog.error';

// B3 — docs/feature/bakery/B3-pack-types-presets.md กติกา 3, 4, 5 — pure function ใช้ทั้งตอนบันทึก (โยน error ตัวแรก) และตอนอ่าน (ป้าย "ต้องแก้")
// products = แป้งที่ไม่ถูกลบของร้าน พร้อมไส้ที่ไม่ถูกลบ (ไส้ใต้แป้งที่ถูกลบไม่อยู่ในนี้ — L1)
const bag: PresetPackState = {ballCount: 10, isActive: true};
const kati: CatalogProductState = {
    id: 'kati', isActive: true,
    attributes: ['dark', 'white', 'raisin', 'pine', 'floss'].map((id) => ({id, isActive: true})),
};
const plain: CatalogProductState = {id: 'plain', isActive: true, attributes: []}; // แป้งที่ไม่มีไส้
const products = [kati, plain];
const mixed = ['dark', 'white', 'raisin', 'pine', 'floss'].map((id) => ({productId: 'kati', productAttributeId: id, ballCount: 2}));

describe('presetProblems', () => {
    it('Rule B: บันทึกสูตรได้เมื่อจำนวนลูกรวมเท่าขนาดแพ็กพอดี (กะทิคละไส้ 5 ไส้ × 2 = 10)', () => {
        expect(presetBallTotal(mixed)).toBe(10);
        expect(presetProblems(mixed, bag, products)).toEqual([]);
    });

    it('Rule B: ขาดหรือเกินแม้ 1 ลูก บันทึกไม่ได้', () => {
        const short = mixed.map((item, index) => index === 0 ? {...item, ballCount: 1} : item);
        const over = mixed.map((item, index) => index === 0 ? {...item, ballCount: 3} : item);
        expect(presetProblems(short, bag, products)).toEqual([{code: 'BALL_COUNT_MISMATCH', total: 9, packSize: 10}]);
        expect(presetProblems(over, bag, products)).toEqual([{code: 'BALL_COUNT_MISMATCH', total: 11, packSize: 10}]);
        expect(presetProblemError(presetProblems(short, bag, products)[0])).toBeInstanceOf(PresetBallCountMismatchError);
    });

    it('Rule B: ไม่มีรายการเลย = ใช้ไม่ได้', () => {
        expect(presetProblems([], bag, products).map((problem) => problem.code)).toContain('NO_ITEMS');
    });

    it('Rule C: แป้งหรือไส้ในสูตรถูกลบ/ปิด → ใช้ไม่ได้ พร้อมเหตุผล', () => {
        const darkOff = {...kati, attributes: kati.attributes.map((a) => a.id === 'dark' ? {...a, isActive: false} : a)};
        expect(presetProblems(mixed, bag, [darkOff])).toEqual([{code: 'ATTRIBUTE_UNAVAILABLE', productId: 'kati', productAttributeId: 'dark'}]);

        const darkDeleted = {...kati, attributes: kati.attributes.filter((a) => a.id !== 'dark')};
        expect(presetProblems(mixed, bag, [darkDeleted])).toEqual([{code: 'ATTRIBUTE_UNAVAILABLE', productId: 'kati', productAttributeId: 'dark'}]);

        // แป้งปิด/ลบ → ทุกแถวของแป้งนั้นใช้ไม่ได้ (แจ้งต่อแป้ง ไม่ซ้ำต่อแถว)
        expect(presetProblems(mixed, bag, [{...kati, isActive: false}])).toEqual([{code: 'PRODUCT_UNAVAILABLE', productId: 'kati'}]);
        expect(presetProblems(mixed, bag, [])).toEqual([{code: 'PRODUCT_UNAVAILABLE', productId: 'kati'}]);
        expect(presetProblemError({code: 'PRODUCT_UNAVAILABLE', productId: 'kati'})).toBeInstanceOf(PresetItemUnavailableError);
    });

    it('Rule C: แพ็กถูกลบ/ปิด → ใช้ไม่ได้', () => {
        expect(presetProblems(mixed, null, products)).toEqual([{code: 'PACK_TYPE_UNAVAILABLE'}]);
        expect(presetProblems(mixed, {...bag, isActive: false}, products)).toEqual([{code: 'PACK_TYPE_UNAVAILABLE'}]);
        expect(presetProblemError({code: 'PACK_TYPE_UNAVAILABLE'})).toBeInstanceOf(PresetPackTypeUnavailableError);
    });

    it('Rule C: เปลี่ยนขนาดแพ็กจนยอดไม่เท่า → ใช้ไม่ได้', () => {
        expect(presetProblems(mixed, {ballCount: 20, isActive: true}, products))
            .toEqual([{code: 'BALL_COUNT_MISMATCH', total: 10, packSize: 20}]);
    });

    it('Rule D: ไส้ต้องเป็นของแป้งในแถวนั้น', () => {
        const chaThai: CatalogProductState = {id: 'chathai', isActive: true, attributes: [{id: 'tea-dark', isActive: true}]};
        const items = [{productId: 'kati', productAttributeId: 'tea-dark', ballCount: 10}];
        expect(presetProblems(items, bag, [kati, chaThai])).toEqual([{code: 'ATTRIBUTE_UNAVAILABLE', productId: 'kati', productAttributeId: 'tea-dark'}]);
    });

    it('Rule D: แป้งที่มีไส้ต้องเลือกไส้ · แป้งที่ไม่มีไส้ ไส้ต้องว่าง', () => {
        const noFilling = [{productId: 'kati', productAttributeId: null, ballCount: 10}];
        expect(presetProblems(noFilling, bag, products)).toEqual([{code: 'ATTRIBUTE_REQUIRED', productId: 'kati'}]);
        expect(presetProblemError({code: 'ATTRIBUTE_REQUIRED', productId: 'kati'})).toBeInstanceOf(PresetAttributeRequiredError);

        expect(presetProblems([{productId: 'plain', productAttributeId: null, ballCount: 10}], bag, products)).toEqual([]);
        expect(presetProblems([{productId: 'plain', productAttributeId: 'dark', ballCount: 10}], bag, products))
            .toEqual([{code: 'ATTRIBUTE_UNAVAILABLE', productId: 'plain', productAttributeId: 'dark'}]);
    });

    it('Rule D: แป้งที่ไส้ถูกปิดหมด เลือกไส้ไม่ได้ จึงไม่บังคับเลือกไส้', () => {
        const allOff = {...kati, attributes: kati.attributes.map((a) => ({...a, isActive: false}))};
        expect(presetProblems([{productId: 'kati', productAttributeId: null, ballCount: 10}], bag, [allOff])).toEqual([]);
    });

    it('Rule D: คู่แป้ง/ไส้ซ้ำในสูตรเดียวไม่ได้ (รวมแป้งไม่มีไส้ซ้ำ)', () => {
        const dup = [{productId: 'kati', productAttributeId: 'dark', ballCount: 5}, {productId: 'kati', productAttributeId: 'dark', ballCount: 5}];
        expect(presetProblems(dup, bag, products)).toEqual([{code: 'DUPLICATE_ITEM', productId: 'kati', productAttributeId: 'dark'}]);
        const plainDup = [{productId: 'plain', productAttributeId: null, ballCount: 5}, {productId: 'plain', productAttributeId: null, ballCount: 5}];
        expect(presetProblems(plainDup, bag, products)).toEqual([{code: 'DUPLICATE_ITEM', productId: 'plain', productAttributeId: null}]);
        expect(presetProblemError(presetProblems(dup, bag, products)[0])).toBeInstanceOf(PresetDuplicateItemError);
    });
});
