import {INotificationChannel} from "@/server/notification/domain/channels/notificationChannel";
import {NotificationMessage, NotificationRecipient} from "@/server/notification/domain/notification";
import {IEmailRepository} from "@/server/share/email/domain/repositories/email.repository";
import {EmailEntity} from "@/server/share/email/domain/entities/email.entity";

const escapeHtml = (value: string): string =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

export class EmailNotificationChannel implements INotificationChannel {
    readonly name = 'email';

    constructor(
        private readonly emailRepository: IEmailRepository,
        // อ่าน template แบบ lazy — อ่านไฟล์เฉพาะตอนส่งอีเมลจริง ไม่ใช่ทุกครั้งที่ประกอบ DI container
        private readonly getTemplate: () => string,
        private readonly sender: { name: string; email: string },
    ) {
    }

    canReach(recipient: NotificationRecipient): boolean {
        return !!recipient.email;
    }

    async send(message: NotificationMessage, recipient: NotificationRecipient): Promise<void> {
        if (!recipient.email) return;
        this.emailRepository.sendEmail(EmailEntity.create({
            to: [recipient.email],
            fromName: this.sender.name,
            fromEmail: this.sender.email,
            subject: message.title,
            content: this.getTemplate().replace('{{body_content}}', this.renderBody(message)),
        }));
    }

    // ทุกข้อความมาจาก tenant/admin (ชื่อหอพัก, เหตุผลที่ปฏิเสธ) จึง escape ก่อนใส่ HTML เสมอ
    private renderBody(message: NotificationMessage): string {
        const paragraphs = message.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('\n');
        const link = message.link
            ? `<a class="reset-btn" href="${escapeHtml(message.link.url)}">${escapeHtml(message.link.label)}</a>`
            : '';
        return `
            <h1 style="color: #1a1a1a; font-size: 20px; font-weight: 600; margin: 0 0 16px 0;">${escapeHtml(message.title)}</h1>
            ${paragraphs}
            ${link}
        `;
    }
}
