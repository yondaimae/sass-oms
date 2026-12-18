import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';

// characterization test — ล็อกพฤติกรรมเดิมของการส่งอีเมลก่อนอัปเกรด nodemailer 7 → 10 (docs/fix/deps/a1-security-upgrades.md)
const sendMail = vi.fn().mockResolvedValue({messageId: 'm-1'});
const createTransport = vi.fn((..._options: unknown[]) => ({sendMail}));
vi.mock('nodemailer', () => ({default: {createTransport: (...args: unknown[]) => createTransport(...args)}}));
const after = vi.fn();
vi.mock('next/server', () => ({after: (task: unknown) => after(task)}));

import {NodemailerRepository} from './nodemailer.repository';
import {EmailEntity} from '@/server/share/email/domain/entities/email.entity';

const email = () => EmailEntity.create({
    to: ['tenant@example.com'],
    fromName: 'CodeNormal Dorm',
    fromEmail: 'no-reply@codenormal.test',
    subject: 'รีเซ็ตรหัสผ่าน',
    content: '<p>hello</p>',
});

describe('NodemailerRepository', () => {
    const saved = {...process.env};
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.EMAIL_SERVER = 'smtp.example.test';
        process.env.EMAIL_PORT = '465';
        process.env.EMAIL_USER = 'mailer@example.test';
        process.env.EMAIL_PASSWORD = 'app-password';
    });
    afterEach(() => {
        process.env = {...saved};
    });

    it('Rule A: sends through the SMTP server, port and account from the environment', () => {
        new NodemailerRepository().sendEmail(email());

        expect(createTransport).toHaveBeenCalledWith({
            host: 'smtp.example.test',
            port: 465,
            auth: {user: 'mailer@example.test', pass: 'app-password'},
        });
    });

    it('Rule A: falls back to port 587 when no port is configured', () => {
        delete process.env.EMAIL_PORT;
        new NodemailerRepository().sendEmail(email());

        expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({port: 587}));
    });

    it('Rule A: sends from the organisation name and address with reply-to, subject and HTML body', () => {
        new NodemailerRepository().sendEmail(email());

        expect(sendMail).toHaveBeenCalledWith({
            from: {name: 'CodeNormal Dorm', address: 'no-reply@codenormal.test'},
            to: ['tenant@example.com'],
            subject: 'รีเซ็ตรหัสผ่าน',
            replyTo: '"CodeNormal Dorm" <no-reply@codenormal.test>',
            html: '<p>hello</p>',
        });
    });

    it('Rule A: hands the send to after() so the request does not wait for SMTP', async () => {
        new NodemailerRepository().sendEmail(email());

        expect(after).toHaveBeenCalledTimes(1);
        await expect(after.mock.calls[0][0]).resolves.toEqual({messageId: 'm-1'});
    });
});
