// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, screen, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import LoginPage from './page';
import {signInEmailAction} from '@/server/auth/infrastructure/actions/signInEmail.action';

// C1 — docs/feature/auth/email-confirmation-and-trial-block.md
vi.mock('@/server/auth/infrastructure/actions/signInEmail.action', () => ({signInEmailAction: vi.fn()}));
vi.mock('@/server/auth/infrastructure/actions/verificationEmailResend.action', () => ({verificationEmailResendAction: vi.fn()}));
const push = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push})}));
// B1 Rule B — ลิงก์สมัครขึ้นกับ PRODUCT.signupEnabled
const product = vi.hoisted(() => ({PRODUCT: {name: 'Bakery', signupEnabled: false, showPlanUi: false, showWorkspaceSwitcher: false, showHelp: false}}));
vi.mock('@/server/share/config/product', () => product);
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));

const signIn = (container: HTMLElement) => {
    fireEvent.change(container.querySelector('input[name="email"]')!, {target: {value: 'owner@example.com'}});
    fireEvent.change(container.querySelector('input[name="password"]')!, {target: {value: 'Password!1'}});
    fireEvent.click(container.querySelector('button[type="submit"]')!);
};

describe('LoginPage', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        product.PRODUCT.signupEnabled = false;
    });

    it('Rule B (B1): หน้าล็อกอินไม่มีลิงก์สมัคร เมื่อ signupEnabled = false', () => {
        render(<LoginPage/>);
        expect(screen.queryByRole('link', {name: /สร้างบัญชี/})).not.toBeInTheDocument();
        expect(document.querySelector('a[href="/signup"]')).toBeNull();
    });

    it('แสดงลิงก์สมัครเมื่อเปิด signup (โค้ด platform คงไว้)', () => {
        product.PRODUCT.signupEnabled = true;
        render(<LoginPage/>);
        expect(screen.getByRole('link', {name: /สร้างบัญชี/})).toHaveAttribute('href', '/signup');
    });

    it('Rule E (B1): หน้าล็อกอินแสดงชื่อแอป Bakery', () => {
        render(<LoginPage/>);
        expect(screen.getAllByText(/Bakery/).length).toBeGreaterThan(0);
    });

    it('Rule A: offers to resend the confirmation email when the account is not confirmed yet', async () => {
        vi.mocked(signInEmailAction).mockResolvedValueOnce({
            success: false, code: 'error.auth.emailNotConfirmed', statusCode: 403, message: 'error.auth.emailNotConfirmed',
        });
        const {container} = render(<LoginPage/>);
        signIn(container);

        await waitFor(() => expect(screen.getByRole('button', {name: /ส่งอีเมลยืนยันอีกครั้ง/})).toBeInTheDocument());
        expect(push).not.toHaveBeenCalled();
    });

    it('does not offer a resend for a wrong password', async () => {
        vi.mocked(signInEmailAction).mockResolvedValueOnce({
            success: false, code: 'error.auth.unauthorized', statusCode: 401, message: 'error.auth.unauthorized',
        });
        const {container} = render(<LoginPage/>);
        signIn(container);
        await waitFor(() => expect(signInEmailAction).toHaveBeenCalled());
        expect(screen.queryByRole('button', {name: /ส่งอีเมลยืนยันอีกครั้ง/})).not.toBeInTheDocument();
    });
});
