# Fix: หน้า /billing ไม่แสดงเลขมิเตอร์ (Water/Electric) ที่บันทึกไว้ ถ้ายังไม่เคย generate บิลของเดือนนั้น

> **สถานะ:** ✅ **Implemented** — ตาม TDD (เขียน spec ก่อน confirm red แล้วค่อยแก้ orchestrator ให้ผ่าน)
> แก้ตามแผนเดิมทุกจุด ไม่มีการปรับดีไซน์ระหว่างทาง — สรุปผลทดสอบอยู่ท้ายเอกสาร (หัวข้อ "สรุปผลการ implement")

## บริบท/ปัญหา

Bug report จากผู้ใช้: บันทึกเลขมิเตอร์ (Meter Record) ของห้องหนึ่งในหน้า Meter Record เรียบร้อยแล้ว แต่พอเปิด
`app/(dashboard)/(protected)/billing/page.tsx` (หน้า "สร้างรอบบิล") คอลัมน์ Water/Electric ของห้องนั้นยังขึ้นว่า
ยังไม่มีข้อมูล (usage เป็น `null`) ทั้งที่บันทึกไปแล้วจริง

### Trace root cause

`BillingPageClient.tsx:237-252` คำนวณ `waterUsage`/`electricUsage` ที่แสดงต่อห้อง **จาก `cyclePeriod.invoice[].meter`
เท่านั้น** ไม่ได้ใช้ `meterRecords` (raw list ที่ fetch แยกมาจาก `meterRecordListAction`) เลย:

```ts
const roomBillingData = useMemo<RoomBillingData[]>(() => {
    return (cyclePeriod?.invoice ?? []).map((inv) => {
        const water = inv.meter.find((m) => m.type === 'WATER');
        const electric = inv.meter.find((m) => m.type === 'ELECTRIC');
        return {
            ...
            waterUsage: water ? water.currentMeter - water.previousMeter : null,
            electricUsage: electric ? electric.currentMeter - electric.previousMeter : null,
            ...
        };
    });
}, [cyclePeriod, roomSubscriptions]);
```

`cyclePeriod` มาจาก `billingCycleAction()` → `BillingCycleOrchestrator.execute()`
(`server/billing/applications/billing-cycle/billingCycle.orchestrator.ts:18-108`) ตัว orchestrator นี้แยกทำงานเป็น
2 branch ตามว่ามี `BillingCycle` row ของเดือนนั้นอยู่แล้วหรือยัง (`list = await billingCycleRepository.findByMonth(...)`):

- **Branch ที่ 1 — มี `BillingCycle` แล้ว** (บรรทัด 31-84): เรียก
  `meterReadingRepository.findByCycle(allRoomIds, cycleMonth, cycleYear)` (บรรทัด 32) ถูกต้อง แล้วแนบเข้า
  `meter: meterDetail` ให้แต่ละห้อง
- **Branch ที่ 2 — ยังไม่มี `BillingCycle`** (บรรทัด 86-107, comment "billing cycle does not exist — return all
  occupied rooms as empty rows") — **ไม่เรียก `meterReadingRepository.findByCycle` เลย** และ hardcode
  `meter: []` (บรรทัด 104) ให้ทุกห้องเสมอ

`BillingCycle` row จะถูกสร้างก็ต่อเมื่อผู้ใช้กด "สร้าง Invoice" (generate) ไปแล้วอย่างน้อย 1 ครั้งสำหรับเดือนนั้น
(`persistGeneration`/`findOrCreateForPeriod` ใน `billingCycle.prisma.repository.ts`) — ซึ่งเป็น **สถานะปกติของทุก
เดือนก่อนกด generate** ผลคือ: ทุกครั้งที่ผู้ใช้บันทึกมิเตอร์ของเดือนที่ยังไม่เคย generate บิล หน้า `/billing` จะตกลง
branch ที่ 2 เสมอ และ Water/Electric usage จะเป็น `null` เสมอ **ทั้งที่ `MeterReading` ถูกบันทึกลง DB ถูกต้องแล้ว**
— นี่คือ root cause จริง ไม่ใช่ปัญหาที่ frontend หรือที่ `meterRecordListAction`

### สรุปช่องว่าง

`meter: []` ใน branch ที่ 2 เป็นโค้ดที่ copy โครงสร้าง `IResponseInvoiceDetail` มาจาก branch ที่ 1 แต่ไม่ได้ผูก
`meterReadingRepository.findByCycle` เข้าไปด้วย — เป็นช่องว่างจาก logic ที่ซ้ำกัน (duplicated branch) ไม่ใช่พฤติกรรม
ที่ตั้งใจ (ไม่มี comment ไหนอธิบายว่าทำไม branch นี้ถึงไม่ต้องมีเลขมิเตอร์)

## แนวทางแก้ไข

รวม logic การ fetch + จับคู่เลขมิเตอร์ต่อห้อง (`meterReadingRepository.findByCycle` + `meterByRoom` +
`meterDetail`) ให้ทำ**ครั้งเดียวแบบ unconditional** ก่อนแยก branch แทนที่จะ duplicate อยู่ใน branch เดียว — วิธีนี้ทำให้
บั๊กแบบนี้ regress ไม่ได้อีก เพราะไม่มีจุดไหนที่ต้อง "จำ" ให้ผูกมิเตอร์เข้าไปเป็นครั้งที่สอง

### Backend (`server/billing`)

`server/billing/applications/billing-cycle/billingCycle.orchestrator.ts` — เขียนใหม่ทั้ง `execute()`:

```ts
async execute(request: RequestListBillingCycleCommand): Promise<IResponseBillingCyclePeriod> {
    const workSpaceId = request.filter?.workSpaceId as string;
    const cycleMonth = request.filter?.cycleMonth as number;
    const cycleYear = request.filter?.cycleYear as number;

    const [list, allRooms] = await Promise.all([
        this.billingCycleRepository.findByMonth(workSpaceId, cycleMonth, cycleYear),
        this.roomRepository.findOccupiedByIds([], workSpaceId),
    ]);

    const allRoomIds = allRooms.map(r => r.id ?? '').filter(Boolean);
    // เดิม: เรียก findByCycle เฉพาะตอนมี BillingCycle อยู่แล้ว (if (list && list.invoices) { ... }) —
    // ทำให้ห้องที่บันทึกมิเตอร์ไปแล้วแต่ยังไม่เคย generate บิลของเดือนนั้น เห็น meter: [] เสมอ ย้ายมาเรียก
    // แบบ unconditional ที่นี่แทน เพื่อให้ทั้ง 2 branch ด้านล่างใช้ข้อมูลชุดเดียวกัน
    const meterReadings = await this.meterReadingRepository.findByCycle(allRoomIds, cycleMonth, cycleYear);
    const meterByRoom = meterReadings.reduce<Map<string, typeof meterReadings>>((acc, m) => {
        if (!acc.has(m.roomId)) acc.set(m.roomId, []);
        acc.get(m.roomId)!.push(m);
        return acc;
    }, new Map());

    const invoiceMap = list?.invoices
        ? new Map(list.invoices.map(inv => [inv.roomId, inv]))
        : new Map<string, NonNullable<typeof list>['invoices'][number]>();

    const invoiceRows = allRooms.map((room): IResponseInvoiceDetail => {
        const roomId = room.id ?? '';
        const invoice = invoiceMap.get(roomId);
        const meters = meterByRoom.get(roomId) ?? [];
        const meterDetail = meters.map(m => ({
            type: m.type,
            previousMeter: m.prevReading,
            currentMeter: m.currReading,
            totalAmount: m.totalAmount ?? 0,
        }));
        if (invoice) {
            return {
                id: invoice.id,
                roomId,
                roomName: room.name,
                baseRent: room.baseRent,
                grandTotal: invoice.grandTotal,
                status: invoice.status,
                meter: meterDetail,
                invoiceItems: invoice.items ?? [],
            };
        }
        return {
            id: undefined,
            roomId,
            roomName: room.name,
            baseRent: room.baseRent,
            grandTotal: 0,
            roomStatus: room.status,
            status: undefined,
            meter: meterDetail,
            invoiceItems: [],
        };
    });

    if (list) {
        return {
            id: list.id,
            status: list.status,
            totalAmount: list.totalAmount ?? 0,
            startDate: list.startDate,
            endDate: list.endDate,
            dueDate: list.dueDate,
            cycleMonth: list.cycleMonth,
            cycleYear: list.cycleYear,
            invoice: invoiceRows,
        };
    }

    // billing cycle does not exist — ยังคืน field ระดับ cycle เป็น undefined/0 เหมือนเดิมทุกอย่าง
    // ต่างแค่ invoiceRows ตอนนี้มีเลขมิเตอร์แนบมาด้วยแล้ว
    return {
        id: undefined,
        status: undefined,
        totalAmount: 0,
        startDate: undefined,
        endDate: undefined,
        dueDate: undefined,
        cycleMonth: undefined,
        cycleYear: undefined,
        invoice: invoiceRows,
    };
}
```

หมายเหตุ: เงื่อนไขเดิม `if (list && list.invoices)` ที่จริงเทียบเท่ากับ `if (list)` เฉยๆ — `findByMonth()` ใน
`billingCycle.prisma.repository.ts` include `invoices` เสมอ ทำให้ Prisma คืน `invoices: []` (array ว่าง, truthy ใน
JS) ไม่เคยคืน `undefined`/`null` เมื่อ `list` มีค่า จึงไม่มี behavior เปลี่ยนจากการย่อเหลือ `if (list)`

ไม่ต้องแก้ interface (`IBillingCycleRepository`, `IRoomRepository`, `IMeterReadingRepository`) หรือ DTO
(`IResponseBillingCyclePeriod`, `IResponseInvoiceDetail`) เลย — ปัญหาอยู่ที่ orchestrator เพียงจุดเดียว
ไม่กระทบ frontend (`BillingPageClient.tsx`/`BillingRoomList.tsx`) เพราะ shape ของ response ไม่เปลี่ยน

## Tests

### Business rule tests (ต้องเขียน/ผ่านก่อนกลุ่มอื่น)

`server/billing/applications/billing-cycle/billingCycle.orchestrator.spec.ts` (ใหม่ — ปัจจุบันยังไม่มี spec ให้
orchestrator นี้เลย):

**Rule A — เลขมิเตอร์ที่บันทึกไว้ของเดือน/ปีที่ร้องขอ ต้องแสดงในรายการห้อง แม้ยังไม่มี `BillingCycle`
ของเดือนนั้น (นี่คือ regression ที่กำลังแก้)**

- `it('includes meter readings for rooms even when no BillingCycle exists yet for the month')`
  — mock `billingCycleRepository.findByMonth` resolve `null`, mock `roomRepository.findOccupiedByIds` resolve
  1-2 ห้อง, mock `meterReadingRepository.findByCycle` resolve reading ของห้องนั้น (`type: 'WATER'`,
  `prevReading: 10`, `currReading: 25`) — ตรวจว่า `result.invoice[0].meter` มี entry ที่ตรงกัน (`previousMeter: 10,
  currentMeter: 25`) ไม่ใช่ `[]`
- `it('calls meterReadingRepository.findByCycle even when no BillingCycle exists yet')`
  — ยืนยันตรงๆ ว่า `findByCycle` ถูกเรียก (ไม่ใช่แค่ผลลัพธ์ถูก แต่พิสูจน์ path เดิมที่ข้าม call นี้ไปเลยถูกลบจริง)

**Rule B — พฤติกรรมเดิมตอนมี `BillingCycle`/invoice อยู่แล้วต้องไม่เปลี่ยน (no regression)**

- `it('still attaches meter readings and invoice data together when a BillingCycle already exists')`
  — mock `findByMonth` resolve cycle ที่มี `invoices: [{roomId, id, status, grandTotal, items}]`, มี meter
  reading ของห้องเดียวกัน — ตรวจว่า `result.invoice[0]` มีทั้ง `id`/`status`/`grandTotal`/`invoiceItems` จาก
  invoice **และ** `meter` จาก reading พร้อมกัน (ครอบคลุมทั้งสอง field ไม่ใช่แค่ field ใดfield หนึ่ง)
- `it('returns cycle-level fields (id, status, totalAmount, dates) from the existing BillingCycle when it exists')`

**Rule C — ห้องที่ไม่มีเลขมิเตอร์บันทึกไว้เลย ต้องได้ `meter: []` (ไม่ error, ไม่ crash จาก `Map` lookup ที่ไม่เจอ)**

- `it('returns meter: [] for a room with no meter readings recorded, without throwing')`

### Wiring / plumbing tests

ไฟล์เดียวกับด้านบน (`billingCycle.orchestrator.spec.ts`):

- `it('calls findByCycle with all occupied room ids and the requested cycleMonth/cycleYear regardless of cycle existence')`
  — รัน orchestrator 2 ครั้ง (ครั้งหนึ่ง `findByMonth` resolve `null`, อีกครั้ง resolve cycle จริง) ตรวจว่า
  argument ที่ส่งเข้า `findByCycle` เหมือนกันทั้งสองครั้ง (roomIds ชุดเดียวกันจาก `findOccupiedByIds`,
  `cycleMonth`/`cycleYear` จาก request filter)
- `it('calls findOccupiedByIds and findByMonth in parallel (Promise.all), not sequentially')`
  — ใช้ mock ที่ resolve หลัง delay สั้นๆ แล้ววัดว่า orchestrator ไม่รอ call แรกเสร็จก่อนเริ่ม call ที่สอง
  (กัน regression ด้าน performance ที่ comment เดิมในโค้ดระบุไว้ว่า "independent queries")
- `it('maps rooms with no matching invoice to id: undefined, status: undefined, grandTotal: 0 (unbilled row shape)')`
  — ยืนยันว่า shape ของห้องที่ยังไม่มี invoice ไม่เปลี่ยนจากเดิม (แค่เพิ่ม `meter` เข้าไป ฟิลด์อื่นเหมือนเดิมทุก
  ตัว)

mock ทั้ง 3 repository (`IBillingCycleRepository`, `IRoomRepository` — contract จาก
`server/billing/domain/contracts/room.repository.ts`, `IMeterReadingRepository` — contract จาก
`server/billing/domain/contracts/meterReading.repository.ts`) ด้วย `vi.fn()` ทั้งหมด ไม่แตะ Prisma/DB จริง
ตาม Testing Strategy ของโปรเจกต์ (`onboardingChecklistRead.orchestrator.spec.ts` เป็น pattern อ้างอิงสำหรับการ mock
`IRoomRepository` ใน billing domain)

## Verification

1. `pnpm lint`, `tsc --noEmit` (หรือ `pnpm build`), `pnpm test` — ต้องผ่านทั้งหมด ไม่มี error/warning ใหม่
2. Manual: เลือกเดือนปัจจุบันที่**ยังไม่เคย**กด "สร้าง Invoice" เลย → บันทึกเลขมิเตอร์ไฟฟ้า/น้ำของห้องหนึ่งผ่านหน้า
   Meter Record → กลับมาหน้า `/billing` เลือกเดือน/ปีเดียวกัน → ยืนยันว่าคอลัมน์ Water/Electric ของห้องนั้นแสดง
   ค่าที่บันทึกแล้ว (ไม่ใช่ `null`/"-") และ `readyRoomCount`/checkbox เลือกห้องทำงานถูกต้องตาม usage ที่เห็นจริง
3. Manual regression: ห้องที่ generate invoice ไปแล้ว (มี `BillingCycle`/`Invoice` ของเดือนนั้น) ต้องยังแสดง
   เลขมิเตอร์ + สถานะ invoice ถูกต้องเหมือนเดิมทุกประการ (ไม่มี regression จาก branch ที่ 1 เดิม)

## สรุปผลการ implement

ทำครบตาม TDD — เขียน `server/billing/applications/billing-cycle/billingCycle.orchestrator.spec.ts` (ใหม่ 8 เทส
ตามแผนข้างบนทุกข้อ) ก่อน รันแล้วยืนยัน red จริง 3 เทส (2 business rule ที่ล็อกบั๊กนี้โดยตรง + 1 wiring test) ส่วน
อีก 5 เทส (no-regression) ผ่านอยู่แล้วตั้งแต่ก่อนแก้ (ยืนยันว่า mock/behavior เดิมยังถูกต้อง) จากนั้นแก้
`billingCycle.orchestrator.ts` ตามแผน (ย้าย `meterReadingRepository.findByCycle` + การจับคู่ต่อห้องมาทำครั้งเดียว
ก่อนแยก branch) แล้วรันซ้ำ — ผ่านครบ 8/8

- `pnpm vitest run server/billing/applications/billing-cycle/billingCycle.orchestrator.spec.ts` → **8/8 ผ่าน**
- `pnpm vitest run server/billing` → **373 tests / 64 test files ผ่านทั้งหมด** (ไม่มี regression ใน billing domain)
- `pnpm vitest run` (ทั้งโปรเจกต์) → **902 tests / 169 test files ผ่านทั้งหมด**
- `tsc --noEmit` → ไม่มี error ใหม่จากไฟล์ที่แก้ในงานนี้ (error ที่เหลือเป็น baseline เดิมของ repo ใน
  `utilitySetting.prisma.repository.spec.ts` และ `room.prisma.repository.spec.ts` — ไม่เกี่ยวกับไฟล์ที่แก้)
- `pnpm lint` (`eslint .`) → 71 problems (37 errors, 34 warnings) เป็น baseline เดิมทั้งหมด ไม่มีรายการใหม่จาก
  `billingCycle.orchestrator.ts`/`.spec.ts`

**ไฟล์ที่แก้/เพิ่ม:**

- `server/billing/applications/billing-cycle/billingCycle.orchestrator.ts` (แก้ `execute()` — ย้าย
  `findByCycle` มาทำแบบ unconditional, รวม `invoiceRows` ให้ทั้ง 2 branch ใช้ร่วมกัน)
- `server/billing/applications/billing-cycle/billingCycle.orchestrator.spec.ts` (ใหม่ — ไม่เคยมี spec ให้
  orchestrator นี้มาก่อน)

**ยังไม่ได้ทำ:** manual verification จริงในเบราว์เซอร์ (ข้อ 2-3 ใน Verification ด้านบน) — ต้อง seed
ห้อง/บันทึกมิเตอร์/login จริง ยังไม่ได้รันเพื่อยืนยัน end-to-end
