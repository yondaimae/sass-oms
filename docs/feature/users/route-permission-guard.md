# Feature: Route-Level Permission Guard (redirect ไป Access Denied)

> สถานะ: ✅ Implemented (2026-09-11) — ผ่าน `pnpm lint`/`pnpm build`/`pnpm test` ครบ (1057 tests) — เพิ่ม
> `hooks/**/*.spec.ts(x)` เข้า `vitest.config.ts` include list ด้วย (ยังไม่เคยมี test ในโฟลเดอร์ `hooks/` มาก่อน)

## บริบท/ปัญหา

ต่อยอดจาก `docs/feature/users/permission-aware-ui.md` (ซ่อน/แสดงปุ่มตาม permission) — สิ่งที่ยังไม่มี: ถ้า user
พิมพ์ URL ตรงๆ (เช่น `/rooms`) โดยไม่ผ่านเมนู (เมนูซ่อนไปแล้วสำหรับ role ที่ไม่มี `view_room`) หน้ายังคง render
ต่อไปเรื่อยๆ

Trace `app/(dashboard)/(protected)/rooms/page.tsx:247-260` (`useEffect` fetch):

```ts
useEffect(() => {
    async function fetchStats() {
        const res = await roomListAction({skip: 0, take: 1000});
        if (isResponseError(res)) return;   // ← ไม่ทำอะไรเลยตอน error
        setRooms(res.data);
        setIsFetch(false);
    }
    if (isFetch) fetchStats();
}, [isFetch]);

if (isFetch) return <RoomsPageSkeleton/>
```

`roomListAction` ต้องการ `'view_room'` (`server/rooms/infrastructure/actions/roomList.action.ts:9`, wire ไปตั้งแต่
`docs/feature/rooms/dynamic-menu-and-permission.md`) — role ที่ไม่มี permission นี้เรียกแล้วจะได้
`ResponseError` กลับมา (`code: 'error.auth.forbidden'`, จาก `PermissionDeniedError` —
`server/auth/domain/errors/auth.error.ts`) แต่ `if (isResponseError(res)) return;` **ไม่ set `isFetch` เป็น
false เลย** ผลคือ `RoomsPageSkeleton` ค้าง render ตลอดไป (infinite loading) ไม่ใช่แค่ UX ไม่ดี — เป็น bug จริงที่
ไม่เคยถูกสังเกตมาก่อนเพราะจนถึงตอนนี้มีแค่ role ที่มี `view_room` เท่านั้นที่เข้าเมนูนี้ได้ผ่าน sidebar

### สิ่งที่มีอยู่แล้วและนำมาต่อยอดได้

- `app/(dashboard)/(protected)/layout.tsx` มี precedent อยู่แล้ว — async Server Component ที่เรียก
  `redirect()` จาก `next/navigation` เมื่อ onboarding checklist ไม่ครบ (ดู
  `docs/feature/settings/force-setting-first-time.md`) — แต่เป็น blanket check เดียวกันทุก route ไม่ใช่ต่อ
  permission แยกกันทีละหน้า จึงใช้ pattern เดียวกันไม่ได้ตรงๆ (แต่ละหน้าต้องการ permission คนละตัว)
- `app/not-found.tsx` มี 404 page ที่ออกแบบไว้แล้ว (generic, ไม่มี dashboard chrome)
- `useDashboardProfile().hasPermission(key)` (จาก permission-aware-ui) resolve ค่าจาก server มาก่อนแล้วตั้งแต่
  `app/(dashboard)/layout.tsx` (async Server Component await ทุก action เสร็จก่อน render อะไรเลย) — เมื่อถึง
  `RoomsPage` (client component) `hasPermission()` มีค่าที่ถูกต้องพร้อมใช้ทันที **ไม่มี race condition/flash
  ของเนื้อหาที่ไม่ควรเห็นก่อน** จึงเช็คระหว่าง render ได้เลยโดยไม่ต้องรอ `useEffect`

## แนวทางแก้ไข

### 1. `app/access-denied/page.tsx` (ใหม่)

หน้า static เรียบง่ายไม่มี dashboard chrome (เหมือน `app/not-found.tsx` — อยู่นอก `(dashboard)` route group)
ข้อความชัดเจนว่าเป็นเรื่อง permission ไม่ใช่หน้าเสีย/หาไม่เจอ — "คุณไม่มีสิทธิ์เข้าถึงหน้านี้ กรุณาติดต่อเจ้าของ
หอพักหรือผู้ดูแลระบบเพื่อขอสิทธิ์" พร้อมปุ่มกลับหน้าแรก (`/`)

### 2. `hooks/useRequirePermission.ts` (ใหม่ — reusable hook)

```ts
"use client"
import {redirect} from "next/navigation"
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context"

export function useRequirePermission(key: string) {
    const {hasPermission} = useDashboardProfile()
    if (!hasPermission(key)) {
        redirect('/access-denied')
    }
}
```

เรียกใน component body ตรงๆ (ไม่ใช่ใน `useEffect`) — `redirect()` ทำงานได้ทั้งใน Server และ Client Component
ของ Next.js (throw signal พิเศษที่ framework ดักจับเอง) เพราะ `permissions` resolve มาจาก server ก่อนหน้านี้แล้ว
จึงไม่มี "แวบเห็นเนื้อหาก่อนโดนเด้ง" — ทุกหน้าที่ต้องการ permission ถัดไป (Meter/Billing/Settings/Staff) เรียก
hook นี้บรรทัดเดียวได้เลย ไม่ต้องเขียนเช็คซ้ำ

### 3. `app/(dashboard)/(protected)/rooms/page.tsx`

- เรียก `useRequirePermission('view_room')` ที่ต้นฟังก์ชัน (หลัง `useDashboardProfile()`/`useState` อื่นๆ ที่มีอยู่
  แล้ว — ตำแหน่งต้องคงที่ทุก render ตาม rules of hooks ปกติ)
- **แก้ bug เดิมไปในตัว** — ตอนนี้ role ที่ไม่มี `view_room` จะไม่มีทางไปถึงจุดที่ `useEffect` เรียก
  `roomListAction()` เลย (`useRequirePermission` redirect ออกไปก่อน) จึง sidestep ปัญหา `isFetch` ค้างได้โดย
  ไม่ต้องแก้ error-handling ของ `useEffect` เพิ่ม — **ไม่ได้แก้ error-handling ทั่วไปของ action อื่นๆ ที่ error
  แบบอื่น** (เช่น network error, DB error) ยังคงพฤติกรรมเดิม (ค้าง skeleton) เพราะนอกขอบเขตของแผนนี้ (คนละ bug
  คนละสาเหตุ)

## Tests

### Business rule tests

**`hooks/useRequirePermission.spec.ts`** (component test, mock `next/navigation` ตาม pattern
`(protected)/layout.spec.tsx`):

- `it('redirects to /access-denied when the actor lacks the required permission')`
- `it('does not redirect when the actor has the required permission')`

### Wiring/plumbing tests

**`app/(dashboard)/(protected)/rooms/page.spec.tsx`** (เพิ่มเข้าไฟล์เดิมจาก permission-aware-ui):

- `it('redirects to /access-denied instead of rendering when the actor lacks view_room')`

## Verification

1. `pnpm lint`
2. `pnpm build`
3. `pnpm test`
4. Manual: role ที่ไม่มี `view_room` พิมพ์ URL `/rooms` ตรงๆ → ต้องเด้งไป `/access-denied` ทันที ไม่เห็น
   skeleton ค้างหรือเนื้อหาห้องพักแวบขึ้นมาก่อน
