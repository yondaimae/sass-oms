import {z} from "zod";
import {InvalidEmailError} from "@/server/share/email/domain/errors/email.error";

export interface EmailEntityProps {
    to: string[];
    fromName: string;
    fromEmail: string;
    subject: string;
    content: string;
}

export class EmailEntity {

    private constructor(
        private readonly _to: string[],
        private readonly _fromName: string,
        private readonly _fromEmail: string,
        private readonly _subject: string,
        private readonly _content: string) {
    }

    public get to(): string[] {
        return this._to;
    }

    public get fromName(): string {
        return this._fromName;
    }

    public get fromEmail(): string {
        return this._fromEmail;
    }

    public get subject(): string {
        return this._subject;
    }

    public get content(): string {
        return this._content;
    }

    public static create(props: EmailEntityProps): EmailEntity {
        props.to.forEach(this.validateEmail);
        return new EmailEntity(props.to, props.fromName, props.fromEmail, props.subject, props.content);
    }

    private static validateEmail(email: string): void {
        // กติกาเดียวกับ DTO (z.email) — อีเมลที่ฟอร์มรับได้ต้องส่งอีเมลออกได้เสมอ (regex เดิมไม่รับ + และ TLD เกิน 4 ตัว
        // ทำให้เพิ่มผู้ใช้สำเร็จครึ่งทาง) ดู docs/fix/users/invite-plus-address-email-invalid.md
        if (!z.email().safeParse(email).success) {
            throw new InvalidEmailError();
        }
    }

}
