// @vitest-environment jsdom
import {afterEach, describe, expect, it, vi} from 'vitest';
import {cleanup, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import {PlanPurchaseSlipDialog} from './PlanPurchaseSlipDialog';

afterEach(cleanup);

describe('PlanPurchaseSlipDialog', () => {
    it('shows the already-signed slip of the purchase (signing happens on click, not on open)', () => {
        render(<PlanPurchaseSlipDialog planName="Starter" signedUrl="https://signed/a.png" onClose={vi.fn()}/>);

        expect(screen.getByRole('dialog')).toHaveTextContent('Starter');
        expect(screen.getByRole('img', {name: /สลิป/})).toHaveAttribute('src', 'https://signed/a.png');
    });
});
