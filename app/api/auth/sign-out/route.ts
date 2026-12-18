import {signOutRoute} from "@/server/share/libs/signOutRoute";
import {signOutAction} from "@/server/auth/infrastructure/actions/signOut.action";

// ออกจากระบบโดยไม่ re-render หน้าเดิม — ดู server/share/libs/signOutRoute.ts
export const dynamic = 'force-dynamic';

export const POST = signOutRoute(signOutAction);
