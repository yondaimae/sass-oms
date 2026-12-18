import {createServerClient} from '@supabase/ssr'
import {type NextRequest, NextResponse} from 'next/server'
import {envDto} from "@/server/share/dto/env.dto";
import {applySessionCookiePolicy, sessionCookieOptions} from "@/server/share/libs/supabase/sessionCookie";
import {CLEAR_SITE_DATA_VALUE, SIGNED_OUT_PARAM} from "@/server/share/libs/signedOut";
import {withReplicaHeader} from "@/server/share/libs/replicaHeader";

export async function updateSession(request: NextRequest) {
    return withReplicaHeader(await resolveSession(request))
}

async function resolveSession(request: NextRequest) {
    let supabaseResponse = NextResponse.next({
        request,
    })

    // With Fluid compute, don't put this client in a global environment
    // variable. Always create a new one on each request.
    const supabase = createServerClient(
        envDto.NEXT_PUBLIC_SUPABASE_URL, envDto.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        {
            // F2 — HttpOnly/Secure(prod)/SameSite=Lax/30 วัน ดู docs/fix/security/session-cookie-axios-token-log.md
            cookieOptions: sessionCookieOptions(),
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet: any, headers: any) {
                    cookiesToSet.forEach(({name, value}: { name: any, value: any }) => request.cookies.set(name, value))
                    supabaseResponse = NextResponse.next({
                        request,
                    })
                    cookiesToSet.forEach(({name, value, options}: { name: any, value: any, options: any }) =>
                        supabaseResponse.cookies.set(name, value, applySessionCookiePolicy(options))
                    )
                    Object.entries(headers || {}).forEach(([key, value]: [string, any]) =>
                        supabaseResponse.headers.set(key, value)
                    )
                },
            },
        }
    )

    // Do not run code between createServerClient and
    // supabase.auth.getUser(). A simple mistake could make it very hard to debug
    // issues with users being randomly logged out.

    // IMPORTANT: If you remove getUser() and you use server-side rendering
    // with the Supabase client, your users may be randomly logged out.
    const {data} = await supabase.auth.getUser()
    const user = data?.user

    if (
        user &&
        (request.nextUrl.pathname.startsWith('/signin') ||
            // ลืม/ตั้งรหัสผ่านใหม่เป็นของคนที่ยังไม่ได้ login — คนที่ login อยู่เปลี่ยนรหัสผ่านใน settings แทน
            request.nextUrl.pathname.startsWith('/forgot-password') ||
            request.nextUrl.pathname.startsWith('/reset-password'))
    ) {
        // signed-in user on a guest-only page — redirect to the dashboard
        const url = request.nextUrl.clone()
        url.pathname = '/'
        return NextResponse.redirect(url)
    }
    if (
        !user &&
        !request.nextUrl.pathname.startsWith('/signin') &&
        !request.nextUrl.pathname.startsWith('/signup') &&
        !request.nextUrl.pathname.startsWith('/forgot-password') &&
        !request.nextUrl.pathname.startsWith('/reset-password') &&
        // C1 — ลิงก์ยืนยันอีเมลเปิดก่อนมี session (docs/feature/auth/email-confirmation-and-trial-block.md)
        !request.nextUrl.pathname.startsWith('/verify-email/') &&
        !request.nextUrl.pathname.startsWith('/privacy') &&
        !request.nextUrl.pathname.startsWith('/terms') &&
        // job ตามเวลา (container cron ภายใน) — ไม่มี session, route ตรวจ CRON_SECRET เอง ดู docs/feature/tenant/plan-expiry-reminder-email.md
        !request.nextUrl.pathname.startsWith('/api/cron/')
    ) {
        // no user, potentially respond by redirecting the user to the login page
        const url = request.nextUrl.clone()
        url.pathname = '/signin'
        return NextResponse.redirect(url)
    }

    // หน้าแรกหลังออกจากระบบ (ไม่มี session แล้วเท่านั้น — ออกไม่สำเร็จจะถูก redirect ไป / ข้างบนแทน) สั่ง browser ล้าง HTTP cache + storage
    // ของเครื่องที่ใช้ร่วมกัน — best-effort ชั้นหนึ่ง ดู docs/fix/cache/onboarding-checklist-stale-across-replicas.md
    if (request.nextUrl.pathname === '/signin' && request.nextUrl.searchParams.has(SIGNED_OUT_PARAM)) {
        supabaseResponse.headers.set('Clear-Site-Data', CLEAR_SITE_DATA_VALUE)
    }

    // IMPORTANT: You *must* return the supabaseResponse object as it is. If you're
    // creating a new response object with NextResponse.next() make sure to:
    // 1. Pass the request in it, like so:
    //    const myNewResponse = NextResponse.next({ request })
    // 2. Copy over the cookies, like so:
    //    myNewResponse.cookies.setAll(supabaseResponse.cookies.getAll())
    // 3. Change the myNewResponse object to fit your needs, but avoid changing
    //    the cookies!
    // 4. Finally:
    //    return myNewResponse
    // If this is not done, you may be causing the browser and server to go out
    // of sync and terminate the user's session prematurely!
    //

    return supabaseResponse
}
