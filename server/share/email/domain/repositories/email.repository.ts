import {EmailEntity} from "@/server/share/email/domain/entities/email.entity";

export interface IEmailRepository {
    sendEmail(emailEntity: EmailEntity): void;
}


