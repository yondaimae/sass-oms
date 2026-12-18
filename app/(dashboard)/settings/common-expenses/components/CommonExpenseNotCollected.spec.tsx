// @vitest-environment jsdom
import {beforeAll, beforeEach, describe, expect, it, vi} from 'vitest';
import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import {getOptions} from '@/app/i18n/settings';

vi.mock('@/server/billing/infrastructure/actions/commonExpenseNotCollectedSet.action', () => ({commonExpenseNotCollectedSetAction: vi.fn()}));
vi.mock('@/components/common/draftBillWarning', () => ({warnIfDraftBill: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));

import {commonExpenseNotCollectedSetAction} from '@/server/billing/infrastructure/actions/commonExpenseNotCollectedSet.action';
import {CommonExpenseNotCollected} from './CommonExpenseNotCollected';

// APP-04a — docs/feature/launch/phase1-sales-launch.md § 7
beforeAll(async () => {
    if (!i18next.isInitialized) await i18next.init(getOptions());
});

describe('CommonExpenseNotCollected', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule B: offers "not collected" when the workspace has no common expense items', async () => {
        vi.mocked(commonExpenseNotCollectedSetAction).mockResolvedValueOnce(undefined);
        const onDone = vi.fn();
        render(<CommonExpenseNotCollected total={0} notCollected={false} onDone={onDone}/>);

        fireEvent.click(screen.getByRole('button', {name: 'หอนี้ไม่เก็บค่าส่วนกลาง'}));

        await waitFor(() => expect(onDone).toHaveBeenCalled());
        expect(commonExpenseNotCollectedSetAction).toHaveBeenCalledTimes(1);
    });

    it('shows the current not-collected state instead of the button once it is set', () => {
        render(<CommonExpenseNotCollected total={0} notCollected onDone={vi.fn()}/>);

        expect(screen.queryByRole('button')).not.toBeInTheDocument();
        expect(screen.getByText(/หอนี้ตั้งไว้ว่าไม่เก็บค่าส่วนกลาง/)).toBeInTheDocument();
    });

    it('shows nothing while the workspace has common expense items', () => {
        const {container} = render(<CommonExpenseNotCollected total={2} notCollected={false} onDone={vi.fn()}/>);

        expect(container).toBeEmptyDOMElement();
    });
});
