import {ResponseError} from "@/server/share/dto/share.dto"

// ส่งให้ useSignOut — เรียก route handler ออกจากระบบด้วย fetch (ไม่ใช่ server action ที่ re-render หน้าเดิมหลังลบ cookie)
// ดู server/share/libs/signOutRoute.ts
export const SIGN_OUT_PATH = '/api/auth/sign-out'
export const PLATFORM_ADMIN_SIGN_OUT_PATH = '/api/auth/admin-sign-out'

export const signOutRequest = (path: string) => async (): Promise<void | ResponseError> => {
    const res = await fetch(path, {method: 'POST', cache: 'no-store', credentials: 'same-origin'})
    // session หมดไปแล้ว (เช่น ออกจากอีก tab) — proxy ส่งไป /signin = ออกจากระบบอยู่แล้ว
    if (res.redirected || res.ok) return
    return await res.json() as ResponseError
}

export const signOutUser = signOutRequest(SIGN_OUT_PATH)
export const signOutPlatformAdmin = signOutRequest(PLATFORM_ADMIN_SIGN_OUT_PATH)
