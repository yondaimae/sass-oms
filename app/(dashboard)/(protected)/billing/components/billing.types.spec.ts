import {describe, it, expect} from 'vitest';
import {sortActivePaymentMethods} from './billing.types';
import {IResponsePaymentMethod} from '@/server/billing/applications/dto/paymentMethod.dto';

const makePaymentMethod = (overrides: Partial<IResponsePaymentMethod> = {}): IResponsePaymentMethod => ({
    id: 'pm-1',
    type: 'PROMPTPAY_QR',
    label: 'พร้อมเพย์',
    isActive: true,
    sortOrder: 1,
    ...overrides,
});

describe('sortActivePaymentMethods()', () => {
    it('excludes inactive payment methods', () => {
        const result = sortActivePaymentMethods([
            makePaymentMethod({id: 'pm-1', isActive: true}),
            makePaymentMethod({id: 'pm-2', isActive: false}),
        ]);
        expect(result.map((pm) => pm.id)).toEqual(['pm-1']);
    });

    it('sorts remaining active methods ascending by sortOrder', () => {
        const result = sortActivePaymentMethods([
            makePaymentMethod({id: 'pm-3', sortOrder: 3}),
            makePaymentMethod({id: 'pm-1', sortOrder: 1}),
            makePaymentMethod({id: 'pm-2', sortOrder: 2}),
        ]);
        expect(result.map((pm) => pm.id)).toEqual(['pm-1', 'pm-2', 'pm-3']);
    });
});
