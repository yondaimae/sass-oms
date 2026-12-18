import {NextResponse} from "next/server";
import {ResponseError} from "@/server/share/dto/share.dto";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {isSameOriginRequest} from "@/server/share/libs/sameOrigin";

// ออกจากระบบผ่าน POST route handler แทนการเรียก server action ตรงจาก client — server action ที่ลบ cookie ทำให้ Next re-render
// หน้าปัจจุบันใน response เดียวกันโดยไม่มี session แล้ว (หน้า dashboard โหลดข้อมูลไม่ได้ / admin เป็น not-found) โผล่ก่อน client
// โหลด /signin ใหม่ — route handler ไม่ re-render อะไร (cookie ที่ action ลบผ่าน cookies() ยังติดไปกับ response นี้)
export const signOutRoute = (action: () => Promise<void | ResponseError>) => async (request: Request) => {
    if (!isSameOriginRequest(request)) {
        return NextResponse.json({success: false, code: 'FORBIDDEN', statusCode: 403, message: 'error.common'}, {status: 403});
    }
    const res = await action();
    const headers = {'Cache-Control': 'no-store'};
    if (isResponseError(res)) return NextResponse.json(res, {status: res.statusCode, headers});
    return NextResponse.json({success: true}, {headers});
};
