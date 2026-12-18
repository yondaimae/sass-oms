// @vitest-environment jsdom
import {afterEach, beforeAll, describe, expect, it, vi} from 'vitest';
import {cleanup, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';
import i18next from 'i18next';
import generatePayload from 'promptpay-qr';
import {getOptions} from '@/app/i18n/settings';

// แสดง payload ของ QR เป็นข้อความ — ตรวจยอดใน QR ได้ตรงๆ แทนการถอด SVG
vi.mock('qrcode.react', () => ({QRCodeSVG: ({value}: { value: string }) => <div data-testid="promptpay-qr">{value}</div>}));

import {PlatformPaymentChannel} from './PlatformPaymentChannel';

// APP-01 — docs/feature/launch/phase1-sales-launch.md § 2
const CHANNEL = {accountName: 'บริษัท ตัวอย่าง จำกัด', bankName: 'ธนาคารตัวอย่าง', accountNumber: '000-0-00000-0', promptPayId: '0800000000', lineOaUrl: 'https://lin.ee/example'};

describe('PlatformPaymentChannel', () => {
    beforeAll(async () => {
        if (!i18next.isInitialized) await i18next.init(getOptions());
    });
    afterEach(cleanup);

    it('Rule A: QR payload carries the exact amount due, not the plan price', () => {
        render(<PlatformPaymentChannel channel={CHANNEL} amount={167}/>);

        expect(screen.getByTestId('promptpay-qr')).toHaveTextContent(generatePayload('0800000000', {amount: 167}));
    });

    it('shows the bank account the customer transfers to', () => {
        render(<PlatformPaymentChannel channel={{...CHANNEL, promptPayId: null}} amount={120}/>);

        expect(screen.getByText('บริษัท ตัวอย่าง จำกัด')).toBeInTheDocument();
        expect(screen.getByText('ธนาคารตัวอย่าง')).toBeInTheDocument();
        expect(screen.getByText('000-0-00000-0')).toBeInTheDocument();
        expect(screen.queryByTestId('promptpay-qr')).not.toBeInTheDocument();
    });

    it('asks the customer to contact staff (with the LINE link) when no channel is set', () => {
        render(<PlatformPaymentChannel channel={null} amount={120}/>);
        expect(screen.getByTestId('payment-channel-not-ready')).toBeInTheDocument();

        cleanup();
        render(<PlatformPaymentChannel channel={{...CHANNEL, accountNumber: null, promptPayId: null}} amount={120}/>);
        expect(screen.getByTestId('payment-channel-not-ready')).toBeInTheDocument();
        expect(screen.getByRole('link')).toHaveAttribute('href', 'https://lin.ee/example');
    });
});
