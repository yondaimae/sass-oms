import {createClient, SupabaseClient} from "@supabase/supabase-js";
import {envDto} from "@/server/share/dto/env.dto";

// client ใหม่ทุกครั้ง ไม่เก็บ session และไม่ผูก cookie ของ request — ใช้ทำงานแทนผู้ใช้ฝั่ง server ครั้งเดียว (เช่น revoke ทุก session หลัง
// รีเซ็ตรหัส) โดยไม่เปลี่ยน session ของ browser ที่เรียก ดู docs/fix/auth/password-change-revoke-sessions.md
export const createIsolatedSupabaseClient = (): SupabaseClient =>
    createClient(envDto.NEXT_PUBLIC_SUPABASE_URL, envDto.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
        auth: {persistSession: false, autoRefreshToken: false, detectSessionInUrl: false},
    });
