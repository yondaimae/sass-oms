// @vitest-environment jsdom
import {describe, it, expect, vi, beforeEach} from 'vitest';
import {render, fireEvent, waitFor} from '@testing-library/react';
import '@testing-library/jest-dom';
import SignUpPage from './page';
import {signupEmailAction} from '@/server/auth/infrastructure/actions/signupEmail.action';

// C1 — docs/feature/auth/email-confirmation-and-trial-block.md
vi.mock('@/server/auth/infrastructure/actions/signupEmail.action', () => ({signupEmailAction: vi.fn()}));
const push = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push})}));
vi.mock('sonner', () => ({toast: Object.assign(vi.fn(), {success: vi.fn(), error: vi.fn()})}));

const fill = (container: HTMLElement, name: string, value: string) =>
    fireEvent.change(container.querySelector(`input[name="${name}"]`)!, {target: {value}});

describe('SignUpPage', () => {
    beforeEach(() => vi.clearAllMocks());

    it('Rule E: sends the user to the check-email page after sign-up', async () => {
        vi.mocked(signupEmailAction).mockResolvedValueOnce({id: 'u-1', fullName: 'A B'} as never);
        const {container} = render(<SignUpPage/>);
        fill(container, 'firstName', 'สมชาย');
        fill(container, 'lastName', 'ใจดี');
        fill(container, 'email', 'owner+1@example.com');
        fill(container, 'password', 'Password!1');
        fill(container, 'confirmPassword', 'Password!1');
        fireEvent.click(container.querySelector('button[type="submit"]')!);

        await waitFor(() => expect(push).toHaveBeenCalledWith('/signup/check-email?email=owner%2B1%40example.com'));
    });

    // APP-19 — docs/feature/launch/phase1-sales-launch.md § 6
    it('Rule D: shows an error under the confirm field and does not submit when passwords differ', async () => {
        const {container} = render(<SignUpPage/>);
        fill(container, 'firstName', 'สมชาย');
        fill(container, 'lastName', 'ใจดี');
        fill(container, 'email', 'owner@example.com');
        fill(container, 'password', 'Password!1');
        fill(container, 'confirmPassword', 'Password!2');
        fireEvent.submit(container.querySelector('form')!);

        // ข้อความผ่าน t() ซึ่งไม่ได้ init i18n ใน test — ตรวจว่า FormControl (div ที่ห่อช่อง) ถูกทำเครื่องหมาย error แทน
        await waitFor(() => expect(container.querySelector('input[name="confirmPassword"]')!.parentElement).toHaveAttribute('aria-invalid', 'true'));
        expect(signupEmailAction).not.toHaveBeenCalled();
    });

    it('Rule D: disables the submit button while the confirm field does not match', () => {
        const {container} = render(<SignUpPage/>);
        fill(container, 'password', 'Password!1');
        fill(container, 'confirmPassword', 'Password!');

        expect(container.querySelector('button[type="submit"]')).toBeDisabled();
    });
});
