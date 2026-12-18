// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import ForgotPasswordPage from './page';
import {forgotPasswordAction} from '@/server/auth/infrastructure/actions/forgotPassword.action';

vi.mock('@/server/auth/infrastructure/actions/forgotPassword.action', () => ({
    forgotPasswordAction: vi.fn(),
}));

const {toastSuccess, toastError} = vi.hoisted(() => ({
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
}));
vi.mock('sonner', () => ({
    toast: Object.assign(vi.fn(), {success: toastSuccess, error: toastError}),
}));

const submit = async (email: string) => {
    render(<ForgotPasswordPage/>);
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {target: {value: email}});
    fireEvent.click(screen.getByRole('button', {name: /ส่งลิงก์รีเซ็ตรหัสผ่าน/}));
};

describe('ForgotPasswordPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('shows the same generic success panel regardless of whether the submitted email exists', async () => {
        vi.mocked(forgotPasswordAction).mockResolvedValue(undefined);

        await submit('exists@example.com');

        await waitFor(() => expect(screen.getByText('ตรวจสอบอีเมลของคุณ')).toBeInTheDocument());
        expect(toastSuccess).toHaveBeenCalledTimes(1);
        expect(toastError).not.toHaveBeenCalled();
    });

    it('shows the rate-limit error toast instead of the success panel when the request is throttled', async () => {
        vi.mocked(forgotPasswordAction).mockResolvedValue({
            success: false,
            code: 'error.auth.tooManyResetRequests',
            statusCode: 429,
            message: 'error.auth.tooManyResetRequests',
        });

        await submit('user@example.com');

        await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
        expect(toastSuccess).not.toHaveBeenCalled();
        expect(screen.queryByText('ตรวจสอบอีเมลของคุณ')).not.toBeInTheDocument();
    });
});
