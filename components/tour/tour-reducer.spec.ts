import {describe, it, expect} from 'vitest';
import {tourReducer, TourState} from './tour-reducer';

const totalSteps = 3;

describe('tourReducer', () => {
    it('START activates the tour at step 0', () => {
        const state: TourState = {active: false, stepIndex: 5};
        const result = tourReducer(state, {type: 'START'}, totalSteps);
        expect(result).toEqual({active: true, stepIndex: 0});
    });

    it('NEXT before the last step only increments stepIndex, active stays true', () => {
        const state: TourState = {active: true, stepIndex: 0};
        const result = tourReducer(state, {type: 'NEXT'}, totalSteps);
        expect(result).toEqual({active: true, stepIndex: 1});
    });

    it('NEXT past the last step behaves the same as FINISH (active becomes false)', () => {
        const state: TourState = {active: true, stepIndex: totalSteps - 1};
        const result = tourReducer(state, {type: 'NEXT'}, totalSteps);
        expect(result.active).toBe(false);
    });

    it('PREV at step 0 is a no-op (stepIndex stays 0, active stays true)', () => {
        const state: TourState = {active: true, stepIndex: 0};
        const result = tourReducer(state, {type: 'PREV'}, totalSteps);
        expect(result).toEqual({active: true, stepIndex: 0});
    });

    it('PREV after step 0 decrements stepIndex', () => {
        const state: TourState = {active: true, stepIndex: 2};
        const result = tourReducer(state, {type: 'PREV'}, totalSteps);
        expect(result).toEqual({active: true, stepIndex: 1});
    });

    it('SKIP always sets active to false regardless of current step', () => {
        const state: TourState = {active: true, stepIndex: 1};
        const result = tourReducer(state, {type: 'SKIP'}, totalSteps);
        expect(result.active).toBe(false);
    });

    it('FINISH always sets active to false', () => {
        const state: TourState = {active: true, stepIndex: 1};
        const result = tourReducer(state, {type: 'FINISH'}, totalSteps);
        expect(result.active).toBe(false);
    });

    // S2a — tour ปิดไว้ (ไม่มี step) จนกว่าจะมีแท็บออเดอร์ B4–B6: START ต้องไม่ทำให้ค้างสถานะ active ที่ไม่มี step ให้แสดง
    it('START does nothing when there are no steps (tour disabled)', () => {
        const state: TourState = {active: false, stepIndex: 0};
        expect(tourReducer(state, {type: 'START'}, 0)).toEqual({active: false, stepIndex: 0});
    });
});
