import {describe, it, expect} from 'vitest';
import {EmailService} from './email.service';

describe('EmailService.getEmailPasswordReset()', () => {
    const fromName = 'CodeNormal Dorm';
    const fromEmail = 'no-reply@dormhub.test';
    const baseUrl = 'https://app.dormhub.test';
    const template = '<html>{{body_content}}</html>';

    it('builds a link pointing to ${baseUrl}/reset-password/${token}', () => {
        const service = new EmailService(fromName, fromEmail, baseUrl);
        const email = service.getEmailPasswordReset(template, ['user@example.com'], 'tok_123');

        expect(email.content).toContain('https://app.dormhub.test/reset-password/tok_123');
    });

    it('sends to the given recipient list using the configured from name/email', () => {
        const service = new EmailService(fromName, fromEmail, baseUrl);
        const email = service.getEmailPasswordReset(template, ['user@example.com'], 'tok_123');

        expect(email.to).toEqual(['user@example.com']);
        expect(email.fromName).toBe(fromName);
        expect(email.fromEmail).toBe(fromEmail);
    });

    it('embeds the body inside the given template placeholder', () => {
        const service = new EmailService(fromName, fromEmail, baseUrl);
        const email = service.getEmailPasswordReset(template, ['user@example.com'], 'tok_123');

        expect(email.content.startsWith('<html>')).toBe(true);
        expect(email.content.endsWith('</html>')).toBe(true);
        expect(email.content).not.toContain('{{body_content}}');
    });
});

describe('EmailService.getEmailUserInvite()', () => {
    const fromName = 'CodeNormal Dorm';
    const fromEmail = 'no-reply@dormhub.test';
    const baseUrl = 'https://app.dormhub.test';
    const template = '<html>{{body_content}}</html>';

    it('builds a link pointing to ${baseUrl}/reset-password/${token} (reuses the reset-password page)', () => {
        const service = new EmailService(fromName, fromEmail, baseUrl);
        const email = service.getEmailUserInvite(template, ['newmember@example.com'], 'tok_456');

        expect(email.content).toContain('https://app.dormhub.test/reset-password/tok_456');
    });

    it('sends to the given recipient list using the configured from name/email', () => {
        const service = new EmailService(fromName, fromEmail, baseUrl);
        const email = service.getEmailUserInvite(template, ['newmember@example.com'], 'tok_456');

        expect(email.to).toEqual(['newmember@example.com']);
        expect(email.fromName).toBe(fromName);
        expect(email.fromEmail).toBe(fromEmail);
    });

    it('embeds the body inside the given template placeholder', () => {
        const service = new EmailService(fromName, fromEmail, baseUrl);
        const email = service.getEmailUserInvite(template, ['newmember@example.com'], 'tok_456');

        expect(email.content.startsWith('<html>')).toBe(true);
        expect(email.content.endsWith('</html>')).toBe(true);
        expect(email.content).not.toContain('{{body_content}}');
    });
});

// S1 — template ที่ใส่ข้อมูลผู้ใช้ลง HTML โดยไม่ escape ถูกลบ (ไม่มีผู้เรียก) ดู docs/fix/security/audit-small-items.md
describe('EmailService templates', () => {
    it('Rule D: the email service exposes no sign-up template', () => {
        const service = new EmailService('Org', 'no-reply@example.com', 'https://example.com');
        expect('getEmailSignUp' in service).toBe(false);
    });
});
