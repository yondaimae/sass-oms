# Feature: Dashboard (แดชบอร์ดภาพรวมหอพัก)

<tip>
สถานะ: ✅ Implemented ตาม TDD ครบทุกจุด (เขียน spec ก่อน ยืนยัน red แล้วค่อยเขียนโค้ดให้ผ่านทีละไฟล์) — Quality
Gates ผ่านหมด: <code>pnpm lint</code> (ไม่มี error/warning ใหม่ในไฟล์ที่แก้), <code>pnpm build</code>
(TypeScript strict ผ่าน), <code>pnpm test</code> (121 files / 679 tests ผ่านทั้งหมด รวม 16 test ใหม่ของ feature
นี้) เหลือแค่ manual verification ผ่าน browser จริง (ต้อง login ด้วย Supabase dev account ซึ่งไม่มีในสภาพแวดล้อมที่
implement — ดูหัวข้อ Verification ข้อ 4)
</tip>

## บริบท/ปัญหา {id="context"}

Sidebar (<path>components/dashboard/sidebar.tsx:56</path>) มีเมนู "แดชบอร์ด" ชี้ไปที่ route <path>/</path>
อยู่แล้ว และ <path>app/page.tsx</path> ก็ต่อ `Sidebar` + `TopBar` ไว้ครบตามโครง layout มาตรฐานของโปรเจกต์แล้ว
เช่นกัน — สิ่งที่ยังไม่ได้ทำคือเนื้อหาข้างในยังเป็น mock data ทั้งหมด ไม่เคยต่อกับ backend จริงเลยสักจุดเดียว:

<procedure title="จุดที่ยังเป็น mock data" id="mock-data-spots">
<step>
<p><path>components/dashboard/stats-cards.tsx:4-41</path> — array <code>stats</code> เป็นตัวเลข hardcode
ภาษาอังกฤษ (<code>"Total Rooms": "48"</code>, <code>"Monthly Revenue": "₱284,000"</code>,
<code>"+12.5% vs last month"</code> ฯลฯ) ไม่มี fetch ใดๆ</p>
</step>
<step>
<p><path>components/dashboard/room-status-table.tsx:21-30</path> — array <code>rooms</code> เป็นห้อง+ชื่อผู้เช่า
ที่แต่งขึ้นเอง (<code>"Maria Santos"</code>, <code>"Juan Dela Cruz"</code> ฯลฯ) ปุ่มเมนู
"View Details / Edit Room / Assign Tenant" ในแต่ละแถว (บรรทัด 78-84, 189-195) ก็ไม่ผูก handler ใดๆ
กดแล้วไม่ทำอะไร</p>
</step>
<step>
<p><path>app/page.tsx:44-49</path> หัวข้อหน้ายังเป็นภาษาอังกฤษ ("Dashboard" / "Welcome back!...") ทั้งที่ทุกหน้าอื่น
ในระบบแปลเป็นไทยหมดแล้ว (ตาม commit ล่าสุด <code>2788fb1</code>, <code>4d62d41</code>, <code>87c6607</code>)</p>
</step>
</procedure>

<note>
ไม่มี concept "ผู้เช่า/tenant ต่อห้อง" ในระบบจริง — ตรวจ <path>prisma/schema/rooms.prisma:10-30</path> แล้ว
<code>Room</code> มีแค่ <code>status: RoomStatus</code> (<code>VACANT</code> | <code>OCCUPIED</code>),
<code>baseRent</code>, <code>roomTypeId</code> (เป็น <code>Int</code> เปล่าๆ ไม่มี relation ไป model ไหนเลย —
ไม่มี <code>RoomType</code> model อยู่ในทุกไฟล์ schema เลยด้วยซ้ำ, grep แล้วไม่เจอ) และไม่มี
<code>Tenant</code>/<code>Resident</code>/<code>Membership</code> ผูกกับห้อง (<code>Membership</code> ใน
<path>workspaces.prisma</path> เป็นเจ้าหน้าที่ที่ login เข้าระบบ ไม่ใช่ผู้เช่า) — คอลัมน์ "Tenant" ใน mock table
จึงเป็นข้อมูลที่ไม่มีทางดึงจริงได้เลย ต้องเปลี่ยนไปโชว์ข้อมูลที่มีจริงแทน ไม่ใช่ปล่อยให้ fallback เป็นค่าว่าง/ค่าแต่งขึ้น
</note>

ระบบมี field ที่ใกล้เคียงและมีข้อมูลจริงรองรับอยู่แล้วคือ **สถานะบิลของห้องในรอบเดือนปัจจุบัน**
(<code>Invoice.status</code>: <code>DRAFT</code> | <code>PUBLISHED</code> | <code>PAID</code>, ผ่าน
<path>server/billing</path>) ซึ่งมีประโยชน์กับหน้า dashboard มากกว่าชื่อผู้เช่าปลอมด้วยซ้ำ (บอกได้ว่าห้องไหนต้อง
ติดตามเก็บเงิน)

## แนวทางแก้ไข {id="solution"}

### Decision: ไม่สร้าง backend domain ใหม่ {id="decision-no-new-domain"}

ไม่สร้าง `server/dashboard` — ประกอบข้อมูลที่ frontend จาก action ที่มีอยู่แล้วทั้งหมด ด้วยเหตุผล:

1. ข้อมูลทุกอย่างที่ dashboard ต้องใช้ดึงได้ครบจาก action ที่มีอยู่แล้ว 2 ตัว:
   - `roomListAction` (<path>server/rooms/infrastructure/actions/roomList.action.ts</path>) —
     รายชื่อห้อง+สถานะ+ราคา
   - `billingCycleAction` (<path>server/billing/infrastructure/actions/billingCycle.action.ts</path>) —
     ดึง `BillingCycle` ของเดือน/ปีที่ระบุ พร้อม `invoice: IResponseInvoiceDetail[]` ของทุกห้องในรอบนั้น
     (คืนค่า object ที่ `id` เป็น `undefined` ถ้ายังไม่มีรอบบิลเดือนนั้น — ปลอดภัย ไม่ throw)
2. มี precedent ตรงในโปรเจกต์อยู่แล้ว — <path>app/billing/report/page.tsx:65-71</path> ก็ประกอบข้อมูลข้าม domain
   (room + billing + meter) แบบนี้เหมือนกัน โดยเรียก `billingCycleAction` ตรงๆ จาก client component แล้วคำนวณ
   ต่อด้วย pure function `computeCycleBreakdown()`
   (<path>app/billing/components/billing.types.ts:123-166</path>) ไม่มี backend module ใหม่แยกออกมาเพื่อ
   "รายงาน/สรุปภาพรวม" เลย — Dashboard เป็นงานประเภทเดียวกัน (read-only aggregation สำหรับแสดงผล ไม่มี business
   rule ที่ต้อง atomic/rollback ข้าม domain) จึงตาม pattern เดิมได้ตรงๆ โดยไม่ต้องเพิ่ม Cross-Domain DI Contract +
   Public Service ให้ domain ใหม่ (เกณฑ์ตาม <path>CLAUDE.md</path> หัวข้อ Domain Events: ใช้ DI Contract เมื่อต้อง
   "รอผลลัพธ์ไปทำ step ถัดไป" หรือ "ต้อง atomic" — dashboard ไม่เข้าเงื่อนไขข้อไหนเลย เป็นแค่ read สองที่มาประกอบ
   แสดงผล)
3. `computeCycleBreakdown()` คำนวณ `statusBreakdown` (count + amount แยกตาม
   `DRAFT`/`PUBLISHED`/`PAID`) ไว้ให้แล้วพอดีกับสิ่งที่ "บิลค้างชำระ" และ "รายได้เดือนนี้" ต้องใช้ — reuse ตรงๆ
   ไม่ต้องเขียนคำนวณซ้ำ (ตาม <path>CLAUDE.md</path> "ไม่ over-engineer" / ไม่สร้าง abstraction ซ้ำของเดิม)

### 1. `components/dashboard/stats-cards.tsx` — ต่อข้อมูลจริง {id="stats-cards-update"}

Fetch ข้อมูลเองภายใน component (ตาม pattern ที่ `TopBar`/`SetupReminderChecklist` ใช้อยู่แล้วสำหรับ widget ในโซน
dashboard — self-contained fetch-on-flag ต่อ widget ไม่ prop-drill จาก <path>app/page.tsx</path>):

```tsx
"use client"
const [isFetch, setIsFetch] = useState(true)
const [rooms, setRooms] = useState<RoomCommand[]>([])
const [cyclePeriod, setCyclePeriod] = useState<IResponseBillingCyclePeriod | null>(null)

useEffect(() => {
    async function fetchData() {
        const now = new Date()
        const [roomsRes, cycleRes] = await Promise.all([
            roomListAction({skip: 0, take: 1000}),
            billingCycleAction({
                filter: {cycleMonth: now.getMonth() + 1, cycleYear: now.getFullYear(), workSpaceId: ''},
                skip: 0, take: 1000,
            }),
        ])
        if (!isResponseError(roomsRes)) setRooms(roomsRes.data)
        if (!isResponseError(cycleRes)) setCyclePeriod(cycleRes)
        setIsFetch(false)
    }
    if (isFetch) fetchData()
}, [isFetch])

const breakdown = useMemo(() => computeCycleBreakdown(cyclePeriod), [cyclePeriod])
const totalRooms = rooms.length
const vacantRooms = rooms.filter(r => r.status === 'VACANT').length
const occupiedRooms = totalRooms - vacantRooms
const occupancyRate = totalRooms > 0 ? Math.round((occupiedRooms / totalRooms) * 100) : 0
const unpaidCount = breakdown.statusBreakdown.DRAFT.count + breakdown.statusBreakdown.PUBLISHED.count
const unpaidAmount = breakdown.statusBreakdown.DRAFT.amount + breakdown.statusBreakdown.PUBLISHED.amount
const monthlyRevenue = breakdown.statusBreakdown.PAID.amount
```
{collapsible="true" collapsed-title="โค้ดตัวอย่าง: fetch + derive stats"}

4 การ์ด (เปลี่ยนทั้ง label และตัดตัวเลข delta ที่แต่งขึ้นเองออกทั้งหมด — แทนด้วย subtitle ที่คำนวณได้จริง):

| การ์ด | ค่าเดิม (mock) | ค่าใหม่ (จริง) | subtitle ใหม่ (จริง แทนของแต่ง) |
|---|---|---|---|
| ห้องทั้งหมด | `"48"` / `"+2 from last month"` | `totalRooms` | `ว่าง {vacantRooms} ห้อง` |
| ห้องมีผู้เช่า | `"42"` / `"87.5% occupancy"` | `occupiedRooms` | `อัตราการเข้าพัก {occupancyRate}%` (ของจริง คำนวณจาก 2 ค่าบนตรงๆ ไม่ใช่ค่าคงที่) |
| บิลค้างชำระ | `"6"` / `"₱18,500 pending"` | `unpaidCount` | `รอชำระ {formatCurrency(unpaidAmount)} บาท` |
| รายได้เดือนนี้ | `"₱284,000"` / `"+12.5% vs last month"` | `formatCurrency(monthlyRevenue)` | `จากบิลที่ชำระแล้วเดือนนี้` (ข้อความอธิบายนิยาม ไม่ใช่ตัวเลขเปรียบเทียบที่ไม่มีข้อมูลจริงรองรับ) |

ใช้ `formatCurrency` จาก <path>app/billing/components/billing.types.ts</path> (มาตรฐานการแสดงเงินที่ใช้ทั่วทั้งโซน
billing อยู่แล้ว — เลิกใช้สัญลักษณ์ `₱` ที่หลงเหลือจาก mock/จาก <path>app/rooms/page.tsx</path>)

### 2. `components/dashboard/room-status-table.tsx` — ต่อข้อมูลจริง, ตัดคอลัมน์ Tenant ที่ไม่มีจริง {id="room-status-table-update"}

Fetch เหมือนข้อ 1 (ยอมรับ trade-off ว่าจะเรียก `roomListAction`/`billingCycleAction` ซ้ำกับ StatsCards อีกรอบ —
ตาม pattern widget ที่ independent ต่อกันในโซนนี้อยู่แล้ว ข้อมูลชุดเล็ก ไม่คุ้มที่จะทำ shared context/cache เพิ่ม
ตอนนี้):

```tsx
const invoiceByRoomId = useMemo(
    () => new Map((cyclePeriod?.invoice ?? []).map(inv => [inv.roomId, inv])),
    [cyclePeriod],
)
const previewRooms = rooms.slice(0, 50) // การ์ด overview เท่านั้น ดูทั้งหมดผ่านปุ่ม "ดูห้องทั้งหมด" (50 = ตรงกับ DefaultPagination.take ที่ใช้ทั่วระบบอยู่แล้ว — server/share/dto/share.dto.ts)
```

เปลี่ยนคอลัมน์ตาราง (desktop) จาก `Room | Floor | Status | Tenant | Actions` เป็น
`ห้อง | ราคา/เดือน | สถานะห้อง | สถานะบิลเดือนนี้`:

- **สถานะห้อง** — reuse `StatusBadge` แบบเดียวกับ <path>app/rooms/page.tsx:42-63</path> (OCCUPIED/VACANT,
  ใช้ design token `var(--primary-light)`/`var(--accent-yellow)` เดิม — ให้หน้า dashboard กับหน้า rooms มี
  visual language เดียวกัน)
- **สถานะบิลเดือนนี้** — badge ใหม่ตาม `invoiceByRoomId.get(room.id)?.status`:

  | เงื่อนไข | Badge ที่แสดง | สี |
  |---|---|---|
  | ห้อง `VACANT` (ไม่มีผู้เช่า) | "ห้องว่าง" (dash เฉยๆ ไม่ใช่ "ยังไม่ออกบิล") | เทา |
  | ห้อง `OCCUPIED` และไม่มี entry/`id` เป็น `undefined` | "ยังไม่ออกบิล" | เทา |
  | `DRAFT` | "ร่างบิล" | เหลือง (token เดียวกับสถานะ VACANT) |
  | `PUBLISHED` | "รอชำระ" | ชมพู/แดงอ่อน — ต้องติดตาม |
  | `PAID` | "ชำระแล้ว" | เขียว/primary |

  <note>
  พบระหว่าง trace โค้ดจริง (ไม่ได้อยู่ในแผนตั้งต้น): <code>BillingCycleOrchestrator.execute()</code>
  (<path>server/billing/applications/billing-cycle/billingCycle.orchestrator.ts:23</path>) เรียก
  <code>roomRepository.findOccupiedByIds([], workSpaceId)</code> ซึ่ง implementation จริง
  (<path>server/rooms/infrastructure/prisma/room.prisma.repository.ts:117-121</path>) กรอง
  <code>status: OCCUPIED</code> เสมอไม่ว่า ids จะว่างหรือไม่ — แปลว่า <code>cyclePeriod.invoice[]</code> มีแค่ห้อง
  ที่ <code>OCCUPIED</code> เท่านั้น ห้อง `VACANT` จะไม่มี entry ใน map เลย ถ้าไม่แยกเคสนี้ ห้องว่างทุกห้องจะโชว์
  "ยังไม่ออกบิล" ซึ่งชวนเข้าใจผิดว่าต้องออกบิลทั้งที่ไม่มีผู้เช่าให้เก็บเงิน — จึงเพิ่มเงื่อนไขแรกขึ้นมาแยกกรณีห้องว่างออก
  </note>

  ใช้ token `var(--primary-light)` / `var(--accent-yellow-light)` / `var(--accent-pink-light)` ชุดเดิมของหน้านี้
  (ไม่ใช้ `cycleStatusStyle`/hex inline ของ <path>app/billing/components/billing.types.ts</path> เพราะเป็นคนละ
  visual system กับโซน dashboard/rooms ที่ใช้ CSS var ทั้งหมด)
- ตัด dropdown เมนู "View Details / Edit Room / Assign Tenant" ต่อแถวออกทั้งหมด — ปุ่มพวกนี้ไม่เคยผูก handler
  จริงอยู่แล้ว (โชว์ค้างเป็น dead UI) และ "Assign Tenant" อ้างอิง concept ที่ไม่มีอยู่ในระบบ ไม่ทำ mock ต่อ —
  ปุ่ม "View All Rooms" ที่ header การ์ด (บรรทัด 102-108 เดิม) เปลี่ยนเป็น `<Link href="/rooms">ดูห้องทั้งหมด</Link>`
  แทน ซึ่งใช้งานได้จริงและพาไปหน้า CRUD เต็มที่มีอยู่แล้ว

### 3. `app/page.tsx` — แปลหัวข้อเป็นไทย {id="page-thai-header"}

```tsx
<h1 className="text-2xl font-bold text-foreground md:text-3xl">แดชบอร์ด</h1>
<p className="mt-1 text-muted-foreground">ภาพรวมของหอพักคุณวันนี้</p>
```

ส่วนอื่นของไฟล์ (`SetupReminderChecklist`, sidebar/topbar wiring) ไม่ต้องแก้

## Tests {id="tests"}

### Business rule tests {id="business-rule-tests"}

สำคัญก่อน — ป้องกัน dashboard โชว์เลขผิด/ข้อมูลปลอม

ที่ `components/dashboard/stats-cards.spec.tsx` (mock `roomListAction`/`billingCycleAction` แบบเดียวกับ
`top-bar.spec.tsx`):

- **Rule A** — Occupied Rooms นับเฉพาะห้องที่ `status === 'OCCUPIED'` จากห้องที่ยังไม่ถูกลบ
  <br/>`it('counts only OCCUPIED rooms as occupied, not the total room count')`
- **Rule B** — บิลค้างชำระนับเฉพาะ `DRAFT` + `PUBLISHED` ของรอบเดือนปัจจุบัน ไม่รวม `PAID`
  <br/>`it('excludes PAID invoices from the unpaid bills count and amount')`
- **Rule C** — รายได้เดือนนี้ต้องเป็นผลรวมของบิลที่ `PAID` เท่านั้น ห้ามรวมยอด DRAFT/PUBLISHED ที่ยังไม่ได้เก็บเงินจริง
  <br/>`it('sums only PAID invoice amounts into monthly revenue, never DRAFT or PUBLISHED')`
- **Rule D** — ถ้ายังไม่มีรอบบิลของเดือนนี้เลย (billingCycleAction คืน object ที่ id เป็น undefined) การ์ดต้องโชว์
  0 ไม่ throw/ไม่ค้าง loading ตลอดไป
  <br/>`it('renders zero stats without crashing when no billing cycle exists for the current month')`
- **Rule E** — ไม่มีตัวเลข delta/เปอร์เซ็นต์เปรียบเทียบเดือนก่อนหน้าที่ไม่มีข้อมูลจริงรองรับ (ของเดิมที่แต่งขึ้น
  เช่น "+12.5% vs last month" ต้องหายไป)
  <br/>`it('never renders the old fabricated comparison text ("vs last month", "from last month")')`

ที่ `components/dashboard/room-status-table.spec.tsx`:

- **Rule F** — badge สถานะบิลของห้อง `OCCUPIED` ต้องอ้างอิงสถานะ invoice จริงของห้องนั้นในรอบเดือนปัจจุบัน ไม่
  fallback เงียบๆ เป็นสถานะใดสถานะหนึ่งเมื่อไม่มีข้อมูล
  <br/>`it('shows "ยังไม่ออกบิล" for an OCCUPIED room with no invoice this cycle, not a false PAID/DRAFT status')`
  <br/>`it("shows each OCCUPIED room's real DRAFT/PUBLISHED/PAID bill status from the current cycle")`
- **Rule G** — ไม่มีชื่อผู้เช่าที่แต่งขึ้น (mock) หลงเหลืออยู่ เพราะระบบไม่มี concept นี้จริง
  <br/>`it('never renders the old mock tenant names ("Maria Santos", "Juan Dela Cruz", etc.)')`
- **Rule H** — เมนู action ต่อแถวที่ไม่ผูก handler จริง (View Details/Edit Room/Assign Tenant) ต้องถูกลบออก
  ไม่ใช่ปล่อยเป็น dead UI
  <br/>`it('does not render the old dead per-row action dropdown')`
- **Rule I** — ห้อง `VACANT` ต้องไม่โชว์ "ยังไม่ออกบิล" (เพราะ `cyclePeriod.invoice[]` มีแค่ห้อง `OCCUPIED`
  ตามที่ trace เจอด้านบน — ถ้าไม่แยกเคสจะเข้าใจผิดว่าห้องว่างต้องออกบิลด้วย)
  <br/>`it('shows a neutral "ห้องว่าง" placeholder for VACANT rooms instead of "ยังไม่ออกบิล"')`

### Wiring/plumbing tests {id="wiring-tests"}

- `it('calls roomListAction and billingCycleAction with the current month/year on mount')` (ทั้งสอง component)
- `it('renders gracefully when roomListAction or billingCycleAction returns an error response')`
  (`isResponseError` guard ต้องกันไม่ให้ component พัง)
- `it('"ดูห้องทั้งหมด" links to /rooms')`
- `it('caps the preview table at 50 rooms when more than 50 rooms exist')`

## Verification {id="verification"}

<procedure title="Verification" id="verification-procedure">
<step>
<p>รัน <code>pnpm lint</code> — ต้องไม่มี error ใหม่</p>
</step>
<step>
<p>รัน <code>pnpm build</code> (<code>tsc --noEmit</code> ครอบใน build) — ต้องผ่าน</p>
</step>
<step>
<p>รัน <code>pnpm test</code> — spec ใหม่ทั้งหมดต้องผ่าน (แดงก่อนตามหลัก TDD แล้วค่อยเขียนโค้ดให้เขียว)</p>
</step>
<step>
<p>Manual: <code>pnpm dev</code> → login → เข้าหน้า <path>/</path> → เทียบตัวเลขในการ์ดกับข้อมูลจริงในหน้า
<path>/rooms</path> และ <path>/billing</path> (เดือนปัจจุบัน) ว่าตรงกัน, ทดสอบกรณียังไม่มีรอบบิลเดือนนี้
(การ์ดต้องโชว์ 0 ไม่ error), ทดสอบ mobile viewport (card view ของ <code>RoomStatusTable</code>)</p>
</step>
</procedure>

## Decision — confirmed โดย user {id="assumptions"}

1. **จำนวนห้องที่โชว์ในตาราง preview = 50 แถวแรก** (confirmed โดย user) ✅ — เรียงตามลำดับเดิมที่
   `roomListAction` คืนมา คือ `createdAt` ล่าสุดก่อน ไม่ได้จัดลำดับพิเศษให้ห้องที่ค้างชำระขึ้นก่อน เลข 50 ตรงกับ
   `DefaultPagination.take` (<path>server/share/dto/share.dto.ts</path>) ที่ใช้เป็นค่ามาตรฐานอยู่แล้วทั่วระบบ
2. **นิยาม "รายได้เดือนนี้" = ผลรวม `grandTotal` ของ invoice ที่ `status === PAID` ในรอบบิลของเดือนปฏิทินปัจจุบัน
   เท่านั้น** (confirmed โดย user) ✅ — ไม่นับบิลที่จ่ายเดือนนี้แต่เป็นของรอบเดือนก่อน เพราะระบบไม่ได้เก็บ
   "วันที่จ่ายจริง" แยกจาก `Invoice.updatedAt` อย่างเป็นทางการ
3. **ใช้หน่วยเงิน "บาท" ตาม `formatCurrency`/`app/billing` ทั้งระบบ** (confirmed โดย user) ✅ — แทนสัญลักษณ์ `₱`
   ที่หลงเหลือใน <path>app/rooms/page.tsx</path> ซึ่งถือเป็นข้อผิดพลาดเดิมที่ไม่เกี่ยวกับงานนี้ ไม่แตะไฟล์นั้น
