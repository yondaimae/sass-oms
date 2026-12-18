# Feature: Navbar Profile Menu — แปลเป็นภาษาไทย + ผูกข้อมูลจริง

> สถานะ: **ดราฟต์แผนเท่านั้น — ยังไม่มีโค้ดถูกแก้**

## บริบท/ปัญหา

Component เดียวที่แสดง profile/login ใน navbar คือ `components/dashboard/top-bar.tsx` (`TopBar`) —
ไม่มี mobile variant แยก (responsive ด้วย Tailwind class ในไฟล์เดียวกัน) และถูก import ตรงๆ ในทุกหน้า
dashboard (`app/page.tsx`, `app/rooms/page.tsx`, `app/billing/**`, `app/settings/**`, `app/users/page.tsx`,
`app/meter-record/page.tsx` — ไม่มี shared layout กลาง แต่ละหน้า mount `TopBar` เอง)

**Trace แล้วพบ 2 ปัญหาซ้อนกันอยู่ ไม่ใช่แค่ปัญหาภาษา:**

### 1. ข้อความ UI chrome เป็นภาษาอังกฤษล้วน ไม่ผ่าน i18n
`top-bar.tsx` import `t`/`MessageKeyMap` อยู่แล้ว (`top-bar.tsx:18-19`) แต่ใช้จริงแค่จุดเดียว (toast error
ตอน sign-out ล้มเหลว, บรรทัด 37) ส่วนที่เหลือ hardcode ภาษาอังกฤษตรงๆ:

| บรรทัด | ข้อความ | บริบท |
|---|---|---|
| 66 | `"View notifications"` | `sr-only` label ปุ่มกระดิ่ง |
| 93 | `"My Account"` | `DropdownMenuLabel` |
| 96 | `"Profile Settings"` | dropdown item (ลิงก์ไป `/settings`) |
| 98 | `"Team Members"` | dropdown item (ยังไม่ผูก href/onClick ใดๆ อยู่แล้ว — นอก scope) |
| 99 | `"Billing"` | dropdown item (ยังไม่ผูก href/onClick ใดๆ อยู่แล้ว — นอก scope) |
| 106 | `"Log out"` | sign-out dropdown item |

โปรเจกต์นี้รองรับแค่ `th` เป็นภาษาเดียวอยู่แล้ว (`app/i18n/settings.ts`: `languages = ["th"]`,
`fallbackLng = "th"`) ยังไม่มี `en` locale ใดๆ ในระบบ — เพราะฉะนั้นนี่ไม่ใช่ปัญหา "สลับภาษาไม่ถูก" แต่เป็น
ข้อความที่**ไม่เคยถูกเดินสาย i18n เลย** และยังไม่มี key domain สำหรับ navbar (`messages/key/content/`
มีแค่ `common`, `email`, `pdpa`, `termAndCondition` — ไม่มี `nav`)

### 2. ข้อมูล user/workspace ที่แสดงเป็น mock ล้วน ไม่ใช่แค่ข้อความภาษาอังกฤษ
- `"John Doe"` / `"JD"` / รูป stock photo (`top-bar.tsx:77-83, 86`) — ไม่ใช่ผู้ใช้ที่ login จริง
- `"Administrator"` (`top-bar.tsx:87`) — ไม่มี field role จริงใน `ProfileEntity`
  (`server/users/domain/entities/profile.entity.ts`) ให้ดึงมาแสดงด้วยซ้ำ
- `"Sunrise Dormitory"` / `"Building A"` (`top-bar.tsx:54,56`) — ไม่ใช่ workspace จริงของผู้ใช้ที่ login

การ "แปลอังกฤษเป็นไทย" ตรงๆ ตามตัวอักษร (เช่นแปล `"Administrator"` → `"ผู้ดูแลระบบ"`) จะแก้แค่ผิวแต่ยังโชว์
identity ปลอมอยู่ดี — ขัดกับหลัก [[feedback_root_cause_over_workaround]] ที่เคยตกลงกันไว้ว่าให้แก้ที่ต้นเหตุ
แทนการ patch ผิว **ที่สำคัญคือ backend สำหรับข้อมูลจริงมีอยู่แล้วและไม่ได้ใช้งาน:**

- `profileReadAction()` (`server/users/infrastructure/actions/profileRead.action.ts`) — คืน
  `ProfileEntity.toJSON()` ของผู้ใช้ที่ login อยู่ (`firstName`, `lastName`, `email`, `avatarUrl`) สร้างไว้
  ตอนทำ `docs/feature/users/profile.md` (หน้า `/settings`) แต่ scope ตอนนั้นหยุดแค่หน้า settings ไม่ได้ผูก
  เข้า `TopBar` ด้วย
- `workSpaceProfileReadAction()` (`server/workSpaces/infrastructure/actions/workSpaceProfileRead.action.ts`)
  — คืน `WorkSpaceEntity.toJSON()` ของ workspace ปัจจุบัน (`name`, `address`, `logoUrl`, ...)

ทั้งสอง action นี้พร้อมใช้ทันที ไม่ต้องเพิ่ม backend ใหม่ — งานนี้แค่ผูก `TopBar` เข้ากับของที่มีอยู่แล้ว

## แนวทางแก้ไข

### Layer 1 — i18n messages (`messages/`)
เพิ่ม content domain ใหม่ `content.nav.*` (ยังไม่มี domain ที่ครอบคลุม UI chrome ของ navbar):

**`messages/key/content/nav.ts`** (ใหม่):
```ts
export const contentNavKey = {
    myAccount: 'content.nav.myAccount',
    profileSettings: 'content.nav.profileSettings',
    teamMembers: 'content.nav.teamMembers',
    billing: 'content.nav.billing',
    logOut: 'content.nav.logOut',
    viewNotifications: 'content.nav.viewNotifications',
    userAvatarAlt: 'content.nav.userAvatarAlt',
} as const
export type ContentNavKey = (typeof contentNavKey)[keyof typeof contentNavKey];
```
แล้ว spread เข้า `messages/key/content/index.ts` (`contentKey`, `ContentKey` union) ตาม pattern เดิม

**`messages/locales/th/content/nav.ts`** (ใหม่):
```ts
export const contentNav = {
    myAccount: 'บัญชีของฉัน',
    profileSettings: 'ตั้งค่าโปรไฟล์',
    teamMembers: 'สมาชิกทีม',
    billing: 'การเรียกเก็บเงิน',
    logOut: 'ออกจากระบบ',
    viewNotifications: 'ดูการแจ้งเตือน',
    userAvatarAlt: 'รูปโปรไฟล์ผู้ใช้',
}
```
แล้ว register เข้า `messages/locales/th/content/index.ts` (`content.nav = contentNav`)

### Layer 2 — `components/dashboard/top-bar.tsx`
1. **แทนที่ข้อความ hardcode ทั้งหมด** ด้วย `t(MessageKeyMap.content.nav.xxx)` ตามตารางด้านบน
2. **ผูกข้อมูลจริงแทน mock** — ใช้ fetch-on-flag pattern เดิมของโปรเจกต์:
   ```ts
   const [isFetch, setIsFetch] = useState(true)
   const [profile, setProfile] = useState<ProfileData | null>(null)
   const [workSpace, setWorkSpace] = useState<WorkSpaceData | null>(null)

   useEffect(() => {
       async function fetchData() {
           const [profileRes, workSpaceRes] = await Promise.all([
               profileReadAction(),
               workSpaceProfileReadAction(),
           ])
           if (!isResponseError(profileRes)) setProfile(profileRes.data)
           if (!isResponseError(workSpaceRes)) setWorkSpace(workSpaceRes.data)
           setIsFetch(false)
       }
       if (isFetch) fetchData()
   }, [isFetch])
   ```
3. **Avatar block:** `src={profile?.avatarUrl ?? undefined}`, fallback initials จาก
   `firstName[0] + lastName[0]`, `alt={t(MessageKeyMap.content.nav.userAvatarAlt)}`
4. **ชื่อ/บรรทัดรอง:** ชื่อ = `${profile?.firstName ?? ''} ${profile?.lastName ?? ''}`.trim() (ข้อมูลจริง
   ไม่ใช่ข้อความที่ต้องแปล), บรรทัดรองใต้ชื่อ **เปลี่ยนจาก `"Administrator"` (ของปลอม) เป็น
   `profile?.email`** (ข้อมูลจริงที่มีอยู่แล้วใน `ProfileEntity`) แทนการทิ้ง role fake ไว้
5. **Building block:** `workSpace?.name` แทน `"Sunrise Dormitory"`; บรรทัดรอง `"Building A"` **ตัดทิ้ง** (ไม่มี
   field แบบนี้ใน `WorkSpaceEntity` จริง) — ถ้าต้องการบรรทัดรอง ให้ใช้ `workSpace?.address` เมื่อมีค่า
   ไม่งั้นซ่อนบรรทัดนั้นไปเลย
6. `isFetch`/error จาก `isResponseError` ไม่ต้อง throw — ถ้า fetch ล้มเหลว component ต้องไม่ crash แค่ไม่
   แสดงชื่อ/รูป (fallback เงียบๆ)

### จุดที่ขอ confirm ก่อน implement
- บรรทัดรองใต้ชื่อผู้ใช้: ใช้ **email** แทน `"Administrator"` ตามข้อ 4 ด้านบน ตกลงตามนี้ไหม (ทางเลือกอื่นคือ
  ซ่อนบรรทัดนี้ไปเลยถ้าไม่อยากโชว์ email ตรงนั้น)
- `"Team Members"` / `"Billing"` ใน dropdown จะแปลเป็นไทยเฉยๆ (ของเดิมก็ไม่มี href/onClick อยู่แล้ว) —
  ไม่ผูก navigation ให้ในงานนี้ ถ้าต้องการผูกด้วยขอแยกเป็นงานใหม่

## Tests

### Business rule tests
กติกาที่ feature นี้ต้องคุ้มครอง (ไม่ใช่การคำนวณเงิน แต่เป็นความถูกต้องของ identity ที่แสดงผลกับผู้ใช้จริง):

- **Rule A — ห้ามแสดง identity ปลอม:** เมื่อโหลดสำเร็จ navbar ต้องแสดงชื่อ/อีเมลของผู้ใช้ที่ login จริง และชื่อ
  workspace จริง (`it('renders the signed-in user's real name and email, not mock "John Doe" data')`,
  `it('renders the current workspace's real name, not mock "Sunrise Dormitory" data')`)
- **Rule B — UI chrome ต้องเป็นภาษาไทยทั้งหมด:** ทุก label คงที่ (menu label, dropdown item, sr-only,
  log-out) ต้องมาจาก `MessageKeyMap.content.nav.*` ไม่มี string ภาษาอังกฤษหลงเหลือ
  (`it('renders every static navbar label in Thai via MessageKeyMap.content.nav')`)
- **Rule C — Sign-out flow ต้องไม่เปลี่ยนพฤติกรรมเดิม:** กด "ออกจากระบบ" ต้องเรียก `signOutAction()` แล้ว
  `router.push('/signin')` เหมือนเดิม, error ต้อง toast ข้อความไทยเดิม (`MessageKeyMap.error.common`)
  (`it('still calls signOutAction and redirects to /signin on success')`,
  `it('still shows the Thai error toast when signOutAction throws')`)
- **Rule D — โหลดข้อมูลจริงล้มเหลวต้องไม่พัง UI:** ถ้า `profileReadAction`/`workSpaceProfileReadAction` คืน
  `ResponseError` navbar ต้อง render ต่อได้ปกติแบบไม่มีชื่อ/รูป แทนที่จะ throw จนทั้งหน้า crash
  (`it('renders without crashing when profile or workspace fetch fails')`)

### Wiring/plumbing tests
- `components/dashboard/top-bar.spec.tsx` (jsdom + Testing Library, `vi.mock` ทั้ง `profileReadAction`,
  `workSpaceProfileReadAction`, `signOutAction`) ครอบ Rule A–D ด้านบนทั้งหมด
- Type check: `MessageKeyMap.content.nav.*` ต้อง type-safe ผ่าน `tsc --noEmit`/`pnpm build`

## Verification
1. `pnpm lint`
2. `pnpm build` (tsc strict typecheck ทั้งโปรเจกต์)
3. `pnpm test` — `top-bar.spec.tsx` ใหม่ต้องผ่าน + suite เดิมทั้งหมดต้องไม่พัง
4. Manual: `pnpm dev`, login จริง, เช็คว่า navbar โชว์ชื่อ/อีเมลผู้ใช้จริง + ชื่อ workspace จริง เป็นภาษาไทย
   ทั้งหมด, กด "ออกจากระบบ" ใช้งานได้ปกติ, ลอง throttle/disconnect network เพื่อดูว่า fetch fail แล้วไม่พัง

## Task Breakdown (ลำดับ implement — TDD)
1. เขียน `top-bar.spec.tsx` ตาม Business rule tests ด้านบนก่อน ยืนยันว่า fail จริง (red)
2. เพิ่ม `content.nav.*` key + Thai locale string + register เข้า index ทั้งสองฝั่ง
3. แก้ `top-bar.tsx`: ผูก `t(...)` แทนข้อความ hardcode ทั้งหมด + wire `profileReadAction`/
   `workSpaceProfileReadAction` แทน mock data ทีละส่วนจนเทสต์ผ่าน (green)
4. รัน `pnpm lint` + `pnpm build` + `pnpm test` ให้ผ่านทั้งหมด
5. Manual verify ตามหัวข้อ Verification
