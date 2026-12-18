// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import {ResendVerificationForm} from './resend-verification-form';
import {verificationEmailResendAction} from '@/server/auth/infrastructure/actions/verificationEmailResend.action';

// C1 — docs/feature/auth/email-confirmation-and-trial-block.md
vi.mock('@/server/auth/infrastructure/actions/verificationEmailResend.action', () => ({
    verificationEmailResendAction: vi.fn(),
}));
const {toastSuccess, toastError} = vi.hoisted(() => ({toastSuccess: vi.fn(), toastError: vi.fn()}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: toastSuccess, error: toastError})}));

describe('ResendVerificationForm', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule C: sends the confirmation email again for the given address', async () => {
        vi.mocked(verificationEmailResendAction).mockResolvedValueOnce(undefined);
        render(<ResendVerificationForm defaultEmail="owner@example.com"/>);
        fireEvent.click(screen.getByRole('button', {name: /ส่งอีเมลยืนยันอีกครั้ง/}));

        await waitFor(() => expect(verificationEmailResendAction).toHaveBeenCalledWith({email: 'owner@example.com'}));
        await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    });

    it('shows the rate-limit message when asked too often', async () => {
        vi.mocked(verificationEmailResendAction).mockResolvedValueOnce({
            success: false, code: 'error.auth.tooManyAttempts', statusCode: 429, message: 'error.auth.tooManyAttempts',
        });
        render(<ResendVerificationForm defaultEmail="owner@example.com"/>);
        fireEvent.click(screen.getByRole('button', {name: /ส่งอีเมลยืนยันอีกครั้ง/}));
        await waitFor(() => expect(toastError).toHaveBeenCalled());
    });

    it('lets the user type the address when none is known', async () => {
        vi.mocked(verificationEmailResendAction).mockResolvedValueOnce(undefined);
        const {container} = render(<ResendVerificationForm/>);
        fireEvent.change(container.querySelector('input[type="email"]')!, {target: {value: 'typed@example.com'}});
        fireEvent.click(screen.getByRole('button', {name: /ส่งอีเมลยืนยันอีกครั้ง/}));
        await waitFor(() => expect(verificationEmailResendAction).toHaveBeenCalledWith({email: 'typed@example.com'}));
    });
});
