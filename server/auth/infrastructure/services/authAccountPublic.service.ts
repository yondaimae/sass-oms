import {IAuthAccountRepository} from "@/server/users/domain/contracts/authAccount.repository";
import {getAuditContext} from "@/server/share/libs/traceContext";
import {AccountCreateUseCase} from "@/server/auth/applications/account-create/accountCreate.usecase";
import {AccountDeleteUseCase} from "@/server/auth/applications/account-delete/accountDelete.usecase";
import {AccountInviteEmailUseCase} from "@/server/auth/applications/account-invite-email/accountInviteEmail.usecase";

export class AuthAccountPublicService implements IAuthAccountRepository {
    constructor(
        private readonly accountCreateUseCase: AccountCreateUseCase,
        private readonly accountDeleteUseCase: AccountDeleteUseCase,
        private readonly accountInviteEmailUseCase: AccountInviteEmailUseCase,
    ) {
    }

    createAccount(email: string) {
        const {traceId, audit} = getAuditContext();
        return this.accountCreateUseCase.handle({email}, traceId, audit);
    }

    deleteAccount(id: string) {
        const {traceId, audit} = getAuditContext();
        return this.accountDeleteUseCase.handle({id}, traceId, audit);
    }

    sendInviteEmail(userId: string, email: string) {
        const {traceId, audit} = getAuditContext();
        return this.accountInviteEmailUseCase.handle({userId, email}, traceId, audit);
    }
}
