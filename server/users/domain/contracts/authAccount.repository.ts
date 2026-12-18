// Contract ของฝั่ง users domain (ผู้เรียก) — implement โดย AuthAccountPublicService (server/auth)
export interface IAuthAccountRepository {
    createAccount(email: string): Promise<{ id: string } | null>;

    deleteAccount(id: string): Promise<void>;

    sendInviteEmail(userId: string, email: string): Promise<void>;
}
