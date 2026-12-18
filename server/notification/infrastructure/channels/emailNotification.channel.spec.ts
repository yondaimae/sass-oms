import {describe, it, expect, vi, beforeEach} from 'vitest';
import {EmailNotificationChannel} from './emailNotification.channel';
import {IEmailRepository} from '@/server/share/email/domain/repositories/email.repository';
import {EmailEntity} from '@/server/share/email/domain/entities/email.entity';

const TEMPLATE = '<html><body>{{body_content}}</body></html>';

describe('EmailNotificationChannel', () => {
    let emailRepository: IEmailRepository;
    let channel: EmailNotificationChannel;

    beforeEach(() => {
        emailRepository = {sendEmail: vi.fn()};
        channel = new EmailNotificationChannel(emailRepository, () => TEMPLATE, {name: 'Dorm', email: 'no-reply@dorm.test'});
    });

    const sent = (): EmailEntity => vi.mocked(emailRepository.sendEmail).mock.calls[0][0];

    it('can reach only recipients that have an email address', () => {
        expect(channel.canReach({email: 'a@example.com'})).toBe(true);
        expect(channel.canReach({lineUserId: 'U1'})).toBe(false);
        expect(channel.canReach({})).toBe(false);
    });

    it('sends one email to the recipient with the title as subject and the lines + link in the template body', async () => {
        await channel.send(
            {title: 'มีรายการซื้อแผนรอตรวจสอบ', lines: ['หอพัก: สุขใจ', 'แผน: Basic'], link: {label: 'ตรวจสอบ', url: 'https://app.test/admin/plan-purchases?status=PENDING'}},
            {name: 'Admin', email: 'admin@example.com'},
        );

        expect(emailRepository.sendEmail).toHaveBeenCalledTimes(1);
        expect(sent().to).toEqual(['admin@example.com']);
        expect(sent().subject).toBe('มีรายการซื้อแผนรอตรวจสอบ');
        expect(sent().fromName).toBe('Dorm');
        expect(sent().fromEmail).toBe('no-reply@dorm.test');
        expect(sent().content).toContain('หอพัก: สุขใจ');
        expect(sent().content).toContain('แผน: Basic');
        expect(sent().content).toContain('href="https://app.test/admin/plan-purchases?status=PENDING"');
        expect(sent().content.startsWith('<html>')).toBe(true);
        expect(sent().content).not.toContain('{{body_content}}');
    });

    it('HTML-escapes tenant-controlled text so a workspace name or reject reason cannot inject markup', async () => {
        await channel.send(
            {title: 'x', lines: ['หอพัก: <script>alert(1)</script>', 'เหตุผล: "><img src=x onerror=alert(1)>'], link: {label: '<b>ไป</b>', url: 'https://app.test/?a=1&b="2"'}},
            {email: 'a@example.com'},
        );
        const html = sent().content;
        expect(html).not.toContain('<script>');
        expect(html).not.toContain('<img');
        expect(html).not.toContain('<b>ไป</b>');
        expect(html).toContain('&lt;script&gt;');
        expect(html).toContain('href="https://app.test/?a=1&amp;b=&quot;2&quot;"');
    });

    it('does not send anything to a recipient without an email address', async () => {
        await channel.send({title: 'x', lines: []}, {lineUserId: 'U1'});
        expect(emailRepository.sendEmail).not.toHaveBeenCalled();
    });

    it('reads the template lazily, only when an email is actually sent', async () => {
        const getTemplate = vi.fn(() => TEMPLATE);
        const lazy = new EmailNotificationChannel(emailRepository, getTemplate, {name: 'Dorm', email: 'no-reply@dorm.test'});
        expect(getTemplate).not.toHaveBeenCalled();
        await lazy.send({title: 'x', lines: []}, {email: 'a@example.com'});
        expect(getTemplate).toHaveBeenCalledTimes(1);
    });
});
