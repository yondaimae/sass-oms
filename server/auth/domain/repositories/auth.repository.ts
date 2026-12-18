export interface IAuthRepository {
    signUpWithEmail(email: string, password: string): Promise<{ id: string } | null>;

    generateLink(email: string, password: string, type: 'signup' | 'recovery'): Promise<{
        id: string,
        token: string
    } | null>;

    verifyEmail(tokenHash: string): Promise<{ id: string; email: string } | null>

    // C1 — ดู docs/feature/auth/email-confirmation-and-trial-block.md
    resendSignupEmail(email: string): Promise<void>

    createConfirmedUser(email: string): Promise<{ id: string } | null>

    deleteUser(userId: string, softDelete: boolean): Promise<void>

    // throw EmailNotConfirmedError เมื่อยังไม่ยืนยันอีเมล — null = credential ผิด
    signInByEmail(email: string, password: string): Promise<{ id: string } | null>

    getUser(): Promise<{ id: string } | null>

    updatePassword(newPassword: string): Promise<'success' | 'same_password' | 'failed'>

    updatePasswordForUser(userId: string, newPassword: string): Promise<'success' | 'same_password' | 'failed'>

    // revoke ทุก session ยกเว้นของ request นี้ (เปลี่ยนรหัสขณะ login) — false = revoke ไม่สำเร็จ
    signOutOtherSessions(): Promise<boolean>

    // revoke ทุก session ของ user (รีเซ็ตรหัส ไม่มี session ในมือ) — false = revoke ไม่สำเร็จ
    // ดู docs/fix/auth/password-change-revoke-sessions.md
    revokeAllSessions(userId: string, newPassword: string): Promise<boolean>

    signOut(): Promise<boolean>
}
