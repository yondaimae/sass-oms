import {IEmailRepository} from "@/server/share/email/domain/repositories/email.repository";
import {EmailEntity} from "@/server/share/email/domain/entities/email.entity";
import nodemailer, {Transporter} from "nodemailer";
import {after} from "next/server";

export class NodemailerRepository implements IEmailRepository {

    sendEmail(emailEntity: EmailEntity) {
        const transporter: Transporter = nodemailer.createTransport({
            host: process.env.EMAIL_SERVER,
            port: parseInt(process.env.EMAIL_PORT || '587', 10),
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASSWORD,
            },
        });
        const {to, fromEmail, fromName, subject, content} = emailEntity;
        after(transporter.sendMail({
            from: {
                name: fromName,
                address: fromEmail
            },
            to,
            subject,
            replyTo: `"${fromName}" <${fromEmail}>`,
            html: content,
        }));
    }
}
