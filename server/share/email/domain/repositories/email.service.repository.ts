import {EmailEntity} from "@/server/share/email/domain/entities/email.entity";

export interface IEmailServiceRepository {
    getEmailPasswordReset(template: string, to: string[], token: string): EmailEntity

    getEmailUserInvite(template: string, to: string[], token: string): EmailEntity
}

