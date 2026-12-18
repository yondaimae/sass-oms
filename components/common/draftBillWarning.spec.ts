import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';

vi.mock('@/server/billing/infrastructure/actions/invoiceDraftExists.action', () => ({invoiceDraftExistsAction: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {warning: vi.fn()})}));

import {invoiceDraftExistsAction} from '@/server/billing/infrastructure/actions/invoiceDraftExists.action';
import {toast} from 'sonner';
import {warnIfDraftBill} from './draftBillWarning';

const WARNING = 'มีบิลร่างของเดือนนี้อยู่ ค่าที่แก้ยังไม่อยู่ในบิลร่าง กรุณาลบบิลร่างแล้วสร้างใหม่';

beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

// Rule I — เตือนเมื่อแก้ค่าตั้งตอนมีบิลร่าง (docs/fix/billing/draft-bill-delete-and-recreate.md)
describe('warnIfDraftBill', () => {
    beforeEach(() => vi.clearAllMocks());

    it('shows the stale-draft warning when a draft bill exists', async () => {
        vi.mocked(invoiceDraftExistsAction).mockResolvedValueOnce(true);
        await warnIfDraftBill();
        expect(toast.warning).toHaveBeenCalledWith(WARNING, expect.anything());
    });

    it('stays silent when there is no draft bill', async () => {
        vi.mocked(invoiceDraftExistsAction).mockResolvedValueOnce(false);
        await warnIfDraftBill();
        expect(toast.warning).not.toHaveBeenCalled();
    });

    it('stays silent when the check itself fails (the save already succeeded)', async () => {
        vi.mocked(invoiceDraftExistsAction).mockRejectedValueOnce(new Error('network'));
        await expect(warnIfDraftBill()).resolves.toBeUndefined();
        vi.mocked(invoiceDraftExistsAction).mockResolvedValueOnce({success: false, code: 'SERVER_ERROR', statusCode: 500, message: 'x'});
        await warnIfDraftBill();
        expect(toast.warning).not.toHaveBeenCalled();
    });
});
