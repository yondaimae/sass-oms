// app/utils/supabase/server.ts
import {createServerClient} from '@supabase/ssr'
import {envDto} from "@/server/share/dto/env.dto";
import {applySessionCookiePolicy, sessionCookieOptions} from "@/server/share/libs/supabase/sessionCookie";
import {ReadonlyRequestCookies} from "next/dist/server/web/spec-extension/adapters/request-cookies";

export async function getSupabaseServer(cookieStore: ReadonlyRequestCookies) {

    return createServerClient(
        envDto.NEXT_PUBLIC_SUPABASE_URL, envDto.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        {
            // F2 — HttpOnly/Secure(prod)/SameSite=Lax/30 วัน ดู docs/fix/security/session-cookie-axios-token-log.md
            cookieOptions: sessionCookieOptions(),
            cookies: {
                getAll() {
                    return cookieStore.getAll()
                },
                setAll(cookiesToSet: any) {
                    try {
                        cookiesToSet.forEach(({name, value, options}: { name: any, value: any, options: any }) =>
                            cookieStore.set(name, value, applySessionCookiePolicy(options))
                        )
                    } catch {
                        // The `setAll` method can be called from a Server Component.
                        // This can be ignored if you have middleware refreshing
                        // user sessions.
                    }
                },
            },
        }
    )
}


