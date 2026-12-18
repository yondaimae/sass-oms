// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import {VerifyEmailClient} from './verify-email-client';
import {verifyEmailAction} from '@/server/auth/infrastructure/actions/verifyEmail.action';

// C1 — docs/feature/auth/email-confirmation-and-trial-block.md
vi.mock('@/server/auth/infrastructure/actions/verifyEmail.action', () => ({verifyEmailAction: vi.fn()}));
vi.mock('@/server/auth/infrastructure/actions/verificationEmailResend.action', () => ({verificationEmailResendAction: vi.fn()}));
const push = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push})}));
const {toastSuccess, toastError} = vi.hoisted(() => ({toastSuccess: vi.fn(), toastError: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: toastSuccess, error: toastError})}));

const confirmButton = () => screen.getByRole('button', {name: /ยืนยันอีเมล/});

describe('VerifyEmailClient', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule B: does not verify on page load (email scanners prefetch links)', async () => {
        render(<VerifyEmailClient token="tok"/>);
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(verifyEmailAction).not.toHaveBeenCalled();
        expect(confirmButton()).toBeEnabled();
    });

    it('Rule B: verifies once when the user clicks confirm and disables the button while verifying', async () => {
        let finish: (value: string) => void = () => undefined;
        vi.mocked(verifyEmailAction).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }) as never);
        render(<VerifyEmailClient token="tok"/>);

        fireEvent.click(confirmButton());
        fireEvent.click(confirmButton());
        expect(confirmButton()).toBeDisabled();
        finish('user-1');

        await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
        expect(verifyEmailAction).toHaveBeenCalledTimes(1);
        expect(verifyEmailAction).toHaveBeenCalledWith('tok');
    });

    it('Rule B: goes to the dashboard after a successful verification', async () => {
        vi.mocked(verifyEmailAction).mockResolvedValueOnce('user-1' as never);
        render(<VerifyEmailClient token="tok"/>);
        fireEvent.click(confirmButton());
        await waitFor(() => expect(push).toHaveBeenCalledWith('/'));
        expect(toastSuccess).toHaveBeenCalled();
    });

    it('Rule B: shows an error and a resend option when the link is invalid or expired', async () => {
        vi.mocked(verifyEmailAction).mockResolvedValueOnce({
            success: false, code: 'error.auth.verifyEmailInvalid', statusCode: 400, message: 'error.auth.verifyEmailInvalid',
        } as never);
        render(<VerifyEmailClient token="tok"/>);
        fireEvent.click(confirmButton());

        await waitFor(() => expect(screen.getByRole('button', {name: /ส่งอีเมลยืนยันอีกครั้ง/})).toBeInTheDocument());
        expect(push).not.toHaveBeenCalled();
    });
});
