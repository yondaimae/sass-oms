// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import {ResetPasswordForm} from './reset-password-form';
import {resetPasswordAction} from '@/server/auth/infrastructure/actions/resetPassword.action';

vi.mock('@/server/auth/infrastructure/actions/resetPassword.action', () => ({
    resetPasswordAction: vi.fn(),
}));

const push = vi.fn();
vi.mock('next/navigation', () => ({
    useRouter: () => ({push}),
}));

const {toastSuccess, toastError} = vi.hoisted(() => ({
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
}));
vi.mock('sonner', () => ({
    toast: Object.assign(vi.fn(), {success: toastSuccess, error: toastError}),
}));

const fillPasswords = (container: HTMLElement, newPassword: string, confirmPassword: string) => {
    fireEvent.change(container.querySelector('input[name="newPassword"]')!, {target: {value: newPassword}});
    fireEvent.change(container.querySelector('input[name="confirmPassword"]')!, {target: {value: confirmPassword}});
};

describe('ResetPasswordForm', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('blocks submit and shows a validation error when newPassword and confirmPassword do not match', async () => {
        const {container} = render(<ResetPasswordForm token="tok_abc"/>);
        fillPasswords(container, 'newPassword1', 'differentPassword1');
        fireEvent.click(screen.getByRole('button', {name: /ตั้งรหัสผ่านใหม่/}));

        await waitFor(() => {
            const control = container.querySelector('input[name="confirmPassword"]')!.closest('[data-slot="form-control"]');
            expect(control).toHaveAttribute('aria-invalid', 'true');
        });
        expect(resetPasswordAction).not.toHaveBeenCalled();
    });

    it('shows the invalid-or-expired-link message, not a generic error, when the token has expired', async () => {
        vi.mocked(resetPasswordAction).mockResolvedValue({
            success: false,
            code: 'error.auth.invalidOrExpiredResetToken',
            statusCode: 400,
            message: 'error.auth.invalidOrExpiredResetToken',
        });

        const {container} = render(<ResetPasswordForm token="tok_expired"/>);
        fillPasswords(container, 'newPassword1', 'newPassword1');
        fireEvent.click(screen.getByRole('button', {name: /ตั้งรหัสผ่านใหม่/}));

        await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
        expect(push).not.toHaveBeenCalled();
    });

    it('redirects to /signin after a successful reset', async () => {
        vi.mocked(resetPasswordAction).mockResolvedValue(undefined);

        const {container} = render(<ResetPasswordForm token="tok_valid"/>);
        fillPasswords(container, 'newPassword1', 'newPassword1');
        fireEvent.click(screen.getByRole('button', {name: /ตั้งรหัสผ่านใหม่/}));

        await waitFor(() => expect(push).toHaveBeenCalledWith('/signin'));
        expect(toastSuccess).toHaveBeenCalledTimes(1);
    });
});
