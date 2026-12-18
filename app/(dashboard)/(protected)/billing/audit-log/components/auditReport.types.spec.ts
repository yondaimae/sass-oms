import {describe, it, expect} from 'vitest';
import {BillingCycleEventAction} from '@/generated/prisma/client';
import {ACTION_LABEL_MAP} from './auditReport.types';

describe('ACTION_LABEL_MAP', () => {
    it('has a label for every BillingCycleEventAction enum value', () => {
        const missing = Object.values(BillingCycleEventAction).filter(
            (action) => !ACTION_LABEL_MAP[action],
        );
        expect(missing).toEqual([]);
    });
});
