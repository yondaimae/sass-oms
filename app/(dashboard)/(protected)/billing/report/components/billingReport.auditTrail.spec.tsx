import {describe, it, expect} from 'vitest';
import {computeReportLineItems} from './billingReport.auditTrail';
import {IResponseInvoiceItem} from '@/server/billing/applications/dto/billingCycle.dto';
import {REASON_INITIAL, REASON_CORRECTION, REASON_WAIVED} from '@/server/billing/domain/constants/auditReason.constant';

const makeItem = (overrides: Partial<IResponseInvoiceItem> = {}): IResponseInvoiceItem => ({
    id: 'item-1',
    invoiceId: 'invoice-1',
    name: 'ค่าไฟฟ้า',
    amount: 500,
    category: 'UTILITY',
    sourceId: 'meter-1',
    isActive: true,
    reason: REASON_INITIAL,
    referenceId: null,
    ...overrides,
});

describe('computeReportLineItems()', () => {
    // Rule C
    it('marks an active item with REASON_INITIAL as state: normal', () => {
        const result = computeReportLineItems([makeItem()]);
        expect(result).toEqual([{item: expect.objectContaining({id: 'item-1'}), state: 'normal'}]);
    });

    // Rule B
    it('marks an active item whose reason differs from REASON_INITIAL as state: revised', () => {
        const item = makeItem({reason: REASON_CORRECTION});
        const result = computeReportLineItems([item]);
        expect(result).toEqual([{item, state: 'revised'}]);
    });

    // Rule D
    it('marks a terminally-inactive item (nothing references it) as state: removed, and still includes it', () => {
        const item = makeItem({isActive: false, reason: REASON_WAIVED, referenceId: null});
        const result = computeReportLineItems([item]);
        expect(result).toEqual([{item, state: 'removed'}]);
    });

    it('hides an inactive item that has been superseded by a newer active item (referenceId points back to it)', () => {
        const oldItem = makeItem({id: 'item-old', isActive: false, reason: REASON_CORRECTION, referenceId: null});
        const newItem = makeItem({id: 'item-new', isActive: true, reason: REASON_CORRECTION, referenceId: 'item-old'});

        const result = computeReportLineItems([oldItem, newItem]);

        expect(result).toEqual([{item: newItem, state: 'revised'}]);
    });

    // Rule A — the tricky edge case: corrected once, then later waived (no new row created on waive)
    it('hides a superseded invoiceItem even when its replacement was later itself deactivated (correction-then-waive chain)', () => {
        const oldItem = makeItem({id: 'item-old', isActive: false, reason: REASON_CORRECTION, referenceId: null});
        const correctedThenWaivedItem = makeItem({id: 'item-new', isActive: false, reason: REASON_WAIVED, referenceId: 'item-old'});

        const result = computeReportLineItems([oldItem, correctedThenWaivedItem]);

        expect(result).toEqual([{item: correctedThenWaivedItem, state: 'removed'}]);
    });

    it('handles multiple independent items on the same invoice, each keeping its own state', () => {
        const normalItem = makeItem({id: 'item-1', category: 'BASE_RENT', reason: REASON_INITIAL});
        const revisedItem = makeItem({id: 'item-2', category: 'UTILITY', reason: REASON_CORRECTION});
        const removedItem = makeItem({id: 'item-3', category: 'SPECIAL_CHARGE', isActive: false, reason: REASON_WAIVED});

        const result = computeReportLineItems([normalItem, revisedItem, removedItem]);

        expect(result.map((r) => r.state)).toEqual(['normal', 'revised', 'removed']);
    });
});
