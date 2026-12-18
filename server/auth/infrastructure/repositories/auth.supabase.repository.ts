import {IAuthRepository} from "@/server/auth/domain/repositories/auth.repository";
import {isAuthError, SupabaseClient} from "@supabase/supabase-js";
import {EmailNotConfirmedError} from "@/server/auth/domain/errors/auth.error";

export class AuthSupabaseRepository implements IAuthRepository {


    constructor(
        private readonly supabaseServer: SupabaseClient,
        private readonly supabaseAdmin: SupabaseClient,
        // client ที่ไม่ผูก cookie ของ request — revokeAllSessions sign in ด้วยมันโดยไม่เปลี่ยน session ของ browser ที่เรียก
        private readonly createIsolatedClient: () => SupabaseClient,
    ) {
    }

    async signUpWithEmail(email: string, password: string): Promise<{ id: string } | null> {
        const {data, error} = await this.supabaseAdmin.auth.signUp({
            email: email,
            password: password,
        });
        if (isAuthError(error)) return null;
        return {id: data.user?.id as string};
    }

    async generateLink(email: string, password: string, type: 'signup' | 'recovery'): Promise<{
        id: string,
        token: string
    } | null> {
        const {data, error} = await this.supabaseAdmin.auth.admin.generateLink({
            type: type, // หรือ 'recovery' สำหรับลืมรหัสผ่าน
            email: email,
            password: password,
        });
        if (isAuthError(error)) return null;
        return {
            id: data.user?.id as string,
            token: data.properties?.hashed_token as string
        }
    }

    // ตั้ง session cookie ของผู้ใช้ผ่าน supabaseServer (เรียกจาก server action) — ยืนยันแล้วเข้า dashboard ได้ทันที
    async verifyEmail(tokenHash: string): Promise<{ id: string; email: string } | null> {
        const {data, error} = await this.supabaseServer.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'email',
        })
        if (isAuthError(error) || !data.user) return null;
        return {id: data.user.id, email: data.user.email as string};
    }

    // C1 — ส่งอีเมลยืนยันการสมัครซ้ำ — Supabase ปฏิเสธ (ยืนยันแล้ว/ไม่มีบัญชี/ติดโควตา) ก็ไม่บอกผู้เรียก (ไม่เปิดเผยว่ามีบัญชีไหม)
    async resendSignupEmail(email: string): Promise<void> {
        await this.supabaseServer.auth.resend({type: 'signup', email});
    }

    // C1 — บัญชีที่ถูกเชิญ: ยืนยันในตัว (ลิงก์เชิญของเราพิสูจน์กล่องจดหมายตอนตั้งรหัส) ไม่ส่งเมล "Confirm signup" ของ Supabase
    async createConfirmedUser(email: string): Promise<{ id: string } | null> {
        const {data, error} = await this.supabaseAdmin.auth.admin.createUser({
            email,
            password: crypto.randomUUID(), // throwaway — ผู้ถูกเชิญตั้งรหัสเองผ่านลิงก์เชิญ
            email_confirm: true,
        });
        if (isAuthError(error) || !data.user) return null;
        return {id: data.user.id};
    }

    async deleteUser(userId: string, softDelete: boolean = false): Promise<void> {
        await this.supabaseAdmin.auth.admin.deleteUser(userId, softDelete);
    }

    async signInByEmail(email: string, password: string): Promise<{ id: string } | null> {
        const {data, error} = await this.supabaseServer.auth.signInWithPassword({email, password});
        // C1 — ยังไม่ยืนยันอีเมล ≠ รหัสผิด: แยก error เพื่อไม่ให้ถูกนับเป็น attempt ล้มเหลว (orchestrator record เฉพาะตอนได้ null)
        if (isAuthError(error) && error.code === 'email_not_confirmed') throw new EmailNotConfirmedError();
        if (isAuthError(error)) return null;
        return {id: data.user?.id as string};
    }

    async getUser(): Promise<{ id: string } | null> {
        const {data, error} = await this.supabaseServer.auth.getUser();
        if (isAuthError(error)) return null;
        return {id: data.user?.id as string};
    }

    async updatePassword(newPassword: string): Promise<'success' | 'same_password' | 'failed'> {
        const {error} = await this.supabaseServer.auth.updateUser({password: newPassword});
        if (!isAuthError(error)) return 'success';
        if (error.code === 'same_password') return 'same_password';
        return 'failed';
    }

    async updatePasswordForUser(userId: string, newPassword: string): Promise<'success' | 'same_password' | 'failed'> {
        const {error} = await this.supabaseAdmin.auth.admin.updateUserById(userId, {password: newPassword});
        if (!isAuthError(error)) return 'success';
        if (error.code === 'same_password') return 'same_password';
        return 'failed';
    }

    async signOutOtherSessions(): Promise<boolean> {
        const {error} = await this.supabaseServer.auth.signOut({scope: 'others'});
        return !isAuthError(error);
    }

    // Supabase ไม่มี admin API revoke ตาม userId — sign in ด้วยรหัสใหม่บน client ชั่วคราวแล้ว sign out แบบ global (revoke ทุก session
    // รวมตัวชั่วคราว) ใช้ API ทางการล้วน ไม่แตะตาราง auth.sessions ตรง ดู docs/fix/auth/password-change-revoke-sessions.md
    async revokeAllSessions(userId: string, newPassword: string): Promise<boolean> {
        const {data: lookup, error: lookupError} = await this.supabaseAdmin.auth.admin.getUserById(userId);
        const email = lookup?.user?.email;
        if (isAuthError(lookupError) || !email) return false;

        const client = this.createIsolatedClient();
        const {error: signInError} = await client.auth.signInWithPassword({email, password: newPassword});
        // ยังไม่ยืนยันอีเมล = sign in ไม่ได้มาตั้งแต่ต้น จึงไม่มี session ให้ revoke (C1 — email confirmation)
        if (isAuthError(signInError) && signInError.code === 'email_not_confirmed') return true;
        if (isAuthError(signInError)) return false;

        const {error: signOutError} = await client.auth.signOut({scope: 'global'});
        return !isAuthError(signOutError);
    }

    async signOut(): Promise<boolean> {
        const {error} = await this.supabaseServer.auth.signOut();
        return !isAuthError(error);
    }
}

