import {IEmailServiceRepository} from "@/server/share/email/domain/repositories/email.service.repository";
import {EmailEntity} from "@/server/share/email/domain/entities/email.entity";

export class EmailService implements IEmailServiceRepository {

    constructor(private readonly fromName: string,
                private readonly fromEmail: string,
                private readonly baseUrl: string,) {
    }

    getEmailPasswordReset(template: string, to: string[], token: string): EmailEntity {
        const subject = 'รีเซ็ตรหัสผ่าน'
        const bodyContents = `
            <h1 style="color: #1a1a1a; font-size: 20px; font-weight: 600; margin: 0 0 16px 0;">
                ขอรีเซ็ตรหัสผ่าน
            </h1>
            <p>
                เราได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชีนี้<br>
                กรุณาคลิกปุ่มด้านล่างนี้เพื่อตั้งรหัสผ่านใหม่
            </p>
            <a class="reset-btn" href="${this.baseUrl}/reset-password/${token}">ตั้งรหัสผ่านใหม่</a>
            <p style="margin-top: 32px;">
                ลิงก์นี้จะหมดอายุใน 1 ชั่วโมงเพื่อความปลอดภัย<br><br>
                หากคุณไม่ได้ร้องขอ กรุณา <b>ไม่ต้องดำเนินการใด ๆ</b> รหัสผ่านเดิมของคุณจะยังใช้งานได้ตามปกติ
            </p>
        `
        const contents = template.replace('{{body_content}}', bodyContents)
        return EmailEntity.create({
            to,
            fromName: this.fromName,
            fromEmail: this.fromEmail,
            subject,
            content: contents
        })
    }

    getEmailUserInvite(template: string, to: string[], token: string): EmailEntity {
        const subject = 'คุณได้รับเชิญเข้าร่วมทีม'
        const bodyContents = `
            <h1 style="color: #1a1a1a; font-size: 20px; font-weight: 600; margin: 0 0 16px 0;">
                ยินดีต้อนรับ
            </h1>
            <p>
                คุณถูกเพิ่มเข้าเป็นสมาชิกในระบบของเรา<br>
                กรุณาคลิกปุ่มด้านล่างนี้เพื่อตั้งรหัสผ่านของคุณก่อนเข้าใช้งานครั้งแรก
            </p>
            <a class="reset-btn" href="${this.baseUrl}/reset-password/${token}">ตั้งรหัสผ่าน</a>
            <p style="margin-top: 32px;">
                ลิงก์นี้จะหมดอายุใน 1 ชั่วโมงเพื่อความปลอดภัย<br><br>
                หากคุณไม่ได้คาดหวังอีเมลนี้ กรุณาติดต่อทีมงานของเรา
            </p>
        `
        const contents = template.replace('{{body_content}}', bodyContents)
        return EmailEntity.create({
            to,
            fromName: this.fromName,
            fromEmail: this.fromEmail,
            subject,
            content: contents
        })
    }
}


