import {signOutRoute} from "@/server/share/libs/signOutRoute";
import {platformAdminSignOutAction} from "@/server/auth/infrastructure/actions/platformAdminSignOut.action";

// platform admin ออกจากระบบโดยไม่ re-render หน้า admin (layout เป็น notFound() เมื่อไม่มี session) — ดู server/share/libs/signOutRoute.ts
export const dynamic = 'force-dynamic';

export const POST = signOutRoute(platformAdminSignOutAction);
