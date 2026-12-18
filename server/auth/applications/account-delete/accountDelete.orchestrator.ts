import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";

export interface AccountDeleteCommand {
    id: string;
}

export class AccountDeleteOrchestrator {
    constructor(private readonly authRepository: IAuthRepository) {
    }

    async execute(command: AccountDeleteCommand): Promise<void> {
        await this.authRepository.deleteUser(command.id, false);
    }
}
