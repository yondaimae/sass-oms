"use client"

import {useState} from "react"
import {
    AlertTriangle,
    BadgePercent,
    BedDouble,
    BookOpen,
    Building2,
    CalendarDays,
    ClipboardList,
    CreditCard,
    DollarSign,
    DoorOpen,
    FileBarChart2,
    Gauge,
    HelpCircle,
    Lock,
    LogIn,
    Menu,
    QrCode,
    Receipt,
    Settings,
    UserCircle,
    Wallet,
} from "lucide-react"
import {Card, CardContent} from "@/components/ui/card"
import {Accordion, AccordionContent, AccordionItem, AccordionTrigger} from "@/components/ui/accordion"
import {Alert, AlertDescription, AlertTitle} from "@/components/ui/alert"
import {Badge} from "@/components/ui/badge"
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from "@/components/ui/table"
import {TenantPlanSummary} from "@/server/tenant/domain/repositories/tenant.repository"
import {PlanPriceTable} from "./components/PlanPriceTable"

type TocItem = { id: string; label: string; icon: typeof BookOpen }

const toc: TocItem[] = [
    {id: "overview", label: "ภาพรวมระบบ", icon: BookOpen},
    {id: "getting-started", label: "เริ่มต้นใช้งาน", icon: LogIn},
    {id: "menu", label: "โครงสร้างเมนู", icon: Menu},
    {id: "rooms", label: "จัดการห้องพัก", icon: DoorOpen},
    {id: "meter", label: "บันทึกมิเตอร์น้ำ-ไฟ", icon: Gauge},
    {id: "settings", label: "ตั้งค่าระบบ", icon: Settings},
    {id: "billing", label: "ใบแจ้งหนี้", icon: Receipt},
    {id: "report", label: "รายงานบิล", icon: FileBarChart2},
    {id: "audit-log", label: "ประวัติการดำเนินการ", icon: ClipboardList},
    {id: "plan", label: "แผนการใช้งาน", icon: Wallet},
    {id: "workspaces-users", label: "หอพักและเจ้าหน้าที่", icon: Building2},
    {id: "account", label: "บัญชีของฉัน", icon: UserCircle},
    {id: "limitations", label: "ข้อจำกัดปัจจุบัน", icon: AlertTriangle},
    {id: "faq", label: "คำถามที่พบบ่อย", icon: HelpCircle},
]

function LockNote({children}: { children: React.ReactNode }) {
    return (
        <Alert className="mt-3 border-[var(--accent-yellow)]/40 bg-[var(--accent-yellow-light)]">
            <Lock className="text-[var(--accent-yellow)]"/>
            <AlertTitle className="text-[var(--accent-yellow)]">ล็อกอัตโนมัติ</AlertTitle>
            <AlertDescription className="text-foreground/80">{children}</AlertDescription>
        </Alert>
    )
}

export function HelpPageClient({plans}: { plans: TenantPlanSummary[] | null }) {
    const [openSections, setOpenSections] = useState<string[]>(["overview", "getting-started"])

    const jumpTo = (id: string) => {
        setOpenSections((prev) => (prev.includes(id) ? prev : [...prev, id]))
        window.setTimeout(() => {
            document.getElementById(id)?.scrollIntoView({behavior: "smooth", block: "start"})
        }, 80)
    }

    return (
        <>
                    <div className="mb-6">
                        <h1 className="text-2xl font-bold text-foreground md:text-3xl">คู่มือการใช้งาน</h1>
                        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                            คู่มือนี้เขียนสำหรับเจ้าหน้าที่หอพักที่ใช้งาน CodeNormal Dorm ในชีวิตประจำวัน
                            ครอบคลุมตั้งแต่เข้าสู่ระบบครั้งแรก จัดการห้องพัก บันทึกมิเตอร์ ไปจนถึงออกบิลและติดตามการชำระเงิน
                        </p>
                    </div>

                    {/* Quick nav */}
                    <Card className="mb-6">
                        <CardContent className="p-4">
                            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                สารบัญ
                            </p>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                                {toc.map((item) => (
                                    <button
                                        key={item.id}
                                        onClick={() => jumpTo(item.id)}
                                        className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-left text-sm text-foreground/80 transition-colors hover:border-primary/40 hover:bg-[var(--primary-light)] hover:text-primary"
                                    >
                                        <item.icon className="h-4 w-4 shrink-0"/>
                                        <span className="truncate">{item.label}</span>
                                    </button>
                                ))}
                            </div>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardContent className="p-2 sm:p-4">
                            <Accordion type="multiple" value={openSections} onValueChange={setOpenSections}>

                                {/* 1. ภาพรวมระบบ */}
                                <AccordionItem value="overview" id="overview" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><BookOpen
                                            className="h-4 w-4 text-primary"/>1. ภาพรวมระบบ</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-3 text-sm leading-relaxed text-foreground/90">
                                        <p>
                                            CodeNormal Dorm คือระบบบริหารหอพักที่รวมงานตั้งแต่ &ldquo;ห้องพัก&rdquo; →
                                            &ldquo;มิเตอร์น้ำ-ไฟ&rdquo; → &ldquo;ค่าใช้จ่ายรายเดือน&rdquo; →
                                            &ldquo;ใบแจ้งหนี้&rdquo; ไว้ในที่เดียว จุดเด่นที่ต้องเข้าใจก่อนใช้งาน:
                                        </p>
                                        <ul className="list-disc space-y-1.5 pl-5">
                                            <li><strong>1 หอพัก = 1 พื้นที่ทำงาน (workspace)</strong> — ข้อมูลห้อง มิเตอร์
                                                บิล ของแต่ละหอแยกจากกันเด็ดขาด บัญชีเดียวมีได้หลายหอตามแผน
                                                และเชิญเจ้าหน้าที่มาช่วยงานได้
                                            </li>
                                            <li><strong>ทุกการแก้ไขมี audit trail</strong> — บิลที่เผยแพร่ไปแล้วจะไม่ถูกเขียนทับตัวเลขเดิม
                                                แต่จะปิดการใช้งานรายการเก่าแล้วสร้างรายการใหม่แทน ย้อนดูได้เสมอว่าใครแก้
                                                ตอนไหน ทำไม
                                            </li>
                                            <li><strong>มีวันตัดรอบบิล (cutoff day)</strong> — ทั้งการบันทึกมิเตอร์และการสร้างรอบบิลจะ
                                                &ldquo;เปิดให้ทำ&rdquo; ก็ต่อเมื่อถึงวันตัดรอบของเดือนนั้นแล้วเท่านั้น
                                            </li>
                                        </ul>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 2. เริ่มต้นใช้งาน */}
                                <AccordionItem value="getting-started" id="getting-started" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><LogIn
                                            className="h-4 w-4 text-primary"/>2. เริ่มต้นใช้งาน</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-4 text-sm leading-relaxed text-foreground/90">
                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">2.1 สมัครสมาชิก (/signup)</p>
                                            <Table className="mt-2">
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead>ช่อง</TableHead>
                                                        <TableHead>หมายเหตุ</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    <TableRow>
                                                        <TableCell>ชื่อ / นามสกุล</TableCell>
                                                        <TableCell className="text-muted-foreground">บังคับกรอก</TableCell>
                                                    </TableRow>
                                                    <TableRow>
                                                        <TableCell>อีเมล</TableCell>
                                                        <TableCell className="text-muted-foreground">ต้องเป็นรูปแบบอีเมลที่ถูกต้อง</TableCell>
                                                    </TableRow>
                                                    <TableRow>
                                                        <TableCell>รหัสผ่าน</TableCell>
                                                        <TableCell className="text-muted-foreground">อย่างน้อย 8 ตัวอักษร
                                                            มีตัวพิมพ์ใหญ่อย่างน้อย 1 ตัว
                                                            และอักขระพิเศษ (เช่น !@#$%) อย่างน้อย 1 ตัว
                                                        </TableCell>
                                                    </TableRow>
                                                </TableBody>
                                            </Table>
                                            <p className="mt-2">
                                                กด &ldquo;สมัครสมาชิก&rdquo; ระบบจะพาไปหน้า &ldquo;ตรวจสอบอีเมล&rdquo; —
                                                <strong> ต้องกดลิงก์ยืนยันในอีเมลก่อนจึงจะเข้าสู่ระบบได้</strong>
                                                ไม่ได้รับอีเมลกดส่งอีกครั้งได้จากหน้านั้น
                                            </p>
                                            <p className="mt-1 text-xs text-muted-foreground">
                                                สมัครได้ด้วยอีเมล + รหัสผ่านเท่านั้น และทดลองใช้ฟรีได้ครั้งเดียวต่ออีเมล
                                            </p>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">2.2 เข้าสู่ระบบ (/signin)</p>
                                            <p>กรอกอีเมล/รหัสผ่าน กด &ldquo;เข้าสู่ระบบ&rdquo; ระบบจะพาไปหน้าแดชบอร์ดหลัก
                                                (/)</p>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">2.3 ลืมรหัสผ่าน</p>
                                            <ol className="list-decimal space-y-1 pl-5">
                                                <li>ที่หน้าเข้าสู่ระบบ กดลิงก์ &ldquo;ลืมรหัสผ่าน?&rdquo;</li>
                                                <li>กรอกอีเมลที่ใช้สมัคร กด &ldquo;ส่งลิงก์รีเซ็ตรหัสผ่าน&rdquo;</li>
                                                <li>ระบบแจ้ง &ldquo;ตรวจสอบอีเมลของคุณ&rdquo; เสมอไม่ว่าอีเมลนั้นจะมีอยู่ในระบบหรือไม่
                                                    (ป้องกันการสุ่มเช็คอีเมลที่มีอยู่จริง)
                                                </li>
                                                <li>เปิดอีเมล กดลิงก์ที่ได้รับ กรอกรหัสผ่านใหม่ (8-32 ตัวอักษร)
                                                    และยืนยันรหัสผ่านอีกครั้ง
                                                </li>
                                                <li>กด &ldquo;ตั้งรหัสผ่านใหม่&rdquo; ระบบพากลับไปหน้าเข้าสู่ระบบ —
                                                    ลิงก์ใช้ได้ครั้งเดียว และทุกอุปกรณ์ที่เคยเข้าสู่ระบบไว้จะถูกออกจากระบบ
                                                </li>
                                            </ol>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">2.4 ตั้งค่าหอพักให้ครบก่อนเริ่มใช้งาน</p>
                                            <p className="mt-1">
                                                หอพักใหม่ยังเข้าเมนูหลักไม่ได้จนกว่าจะตั้งค่าครบ
                                                <strong> 6 ขั้นตอน</strong> (ข้ามไม่ได้ แต่ทำเรียงไหนก่อนก็ได้):
                                            </p>
                                            <ol className="mt-2 list-decimal space-y-1 pl-5">
                                                <li>ข้อมูลหอพัก (ตั้งชื่อหอ — ที่อยู่/เบอร์/โลโก้ไม่บังคับ)</li>
                                                <li>ช่องทางการชำระเงิน</li>
                                                <li>ค่าใช้จ่ายส่วนกลาง (หรือกด &ldquo;หอนี้ไม่เก็บค่าส่วนกลาง&rdquo;)</li>
                                                <li>ค่าสาธารณูปโภค (ค่าน้ำ/ค่าไฟ)</li>
                                                <li>รอบบิล (วันตัดรอบ)</li>
                                                <li>สร้างห้องพัก</li>
                                            </ol>
                                            <p className="mt-2">
                                                <strong>วิซาร์ดสร้างห้องพัก</strong> สร้างห้องทั้งหอในครั้งเดียว 4 ขั้น:
                                                สร้างห้อง (จำนวนอาคาร/ชั้น/ห้องต่อชั้น รูปแบบชื่อห้อง และ
                                                &ldquo;ยกเว้นเลขห้อง&rdquo; เช่น 13 — ระบบข้ามเลขนั้นแต่ยังสร้างครบตามจำนวน)
                                                → ราคา (เรทค่าเช่าของแต่ละห้อง) → สถานะ (แตะห้องที่มีผู้เช่าแล้ว) → สรุป
                                                — ใช้ได้ครั้งเดียวตอนตั้งค่าหอใหม่ หลังจากนั้นเพิ่มห้องทีละห้องที่หน้า
                                                &ldquo;ห้องพัก&rdquo;
                                            </p>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">2.5 แดชบอร์ด (/)</p>
                                            <ul className="list-disc space-y-1 pl-5">
                                                <li>การ์ดสรุป: ห้องทั้งหมด, ห้องมีผู้เช่า (อัตราการเข้าพัก),
                                                    รายได้เดือนนี้จากบิลที่ชำระแล้ว และยอดรอชำระ
                                                </li>
                                                <li><strong>ต้องดำเนินการ</strong> — งานค้างพร้อมปุ่มลัด:
                                                    ยังไม่ได้จดมิเตอร์ (เมื่อถึงวันตัดรอบ), ยังไม่ได้ออกบิลรอบเดือนนี้,
                                                    บิลเลยกำหนดชำระ
                                                </li>
                                                <li>ครั้งแรกที่เข้าแดชบอร์ด ระบบพาชมจุดสำคัญทีละขั้น — ดูจบหรือกดข้ามแล้วจะไม่แสดงอีก</li>
                                            </ul>
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 3. โครงสร้างเมนู */}
                                <AccordionItem value="menu" id="menu" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><Menu
                                            className="h-4 w-4 text-primary"/>3. โครงสร้างเมนู</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-3 text-sm leading-relaxed text-foreground/90">
                                        <p>แถบเมนูซ้ายแสดงเฉพาะเมนูที่บทบาทของคุณมีสิทธิ์ (ดู
                                            <button onClick={() => jumpTo("workspaces-users")}
                                                    className="mx-1 text-primary underline underline-offset-2">หอพักและเจ้าหน้าที่
                                            </button>)
                                        </p>
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>เมนู</TableHead>
                                                    <TableHead>ลิงก์</TableHead>
                                                    <TableHead>คำอธิบาย</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {[
                                                    ["พื้นที่ทำงาน", "/workspaces", "ปักไว้บนสุด — สลับ/สร้าง/แก้ไขหอพัก"],
                                                    ["แดชบอร์ด", "/", "หน้าแรกหลังเข้าสู่ระบบ"],
                                                    ["ห้องพัก", "/rooms", "จัดการห้องพักและสถานะ"],
                                                    ["บันทึกมิเตอร์", "/meter-record", "จดเลขมิเตอร์น้ำ-ไฟรายเดือน"],
                                                    ["ใบแจ้งหนี้", "(กดเพื่อขยายเมนูย่อย)", "สร้าง/เผยแพร่/รับชำระ/แก้ไขบิล, รายงานบิล, ประวัติการดำเนินการ"],
                                                    ["ตั้งค่าระบบ", "(กดเพื่อขยายเมนูย่อย)", "8 หน้าย่อย ดูหัวข้อ 6"],
                                                    ["เจ้าหน้าที่", "/users", "เชิญ/เปลี่ยนบทบาท/นำเจ้าหน้าที่ออก"],
                                                ].map((row) => (
                                                    <TableRow key={row[0]}>
                                                        <TableCell>{row[0]}</TableCell>
                                                        <TableCell className="font-mono text-xs">{row[1]}</TableCell>
                                                        <TableCell className="text-muted-foreground">{row[2]}</TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                        <p>
                                            ส่วน &ldquo;บัญชีของฉัน&rdquo; (โปรไฟล์ส่วนตัว/รหัสผ่าน)
                                            ไม่ได้อยู่ใน Sidebar — เข้าถึงผ่านไอคอนโปรไฟล์มุมขวาบน (TopBar) →
                                            &ldquo;โปรไฟล์การตั้งค่า&rdquo; ดู
                                            <button onClick={() => jumpTo("account")}
                                                    className="mx-1 text-primary underline underline-offset-2">บัญชีของฉัน
                                            </button>
                                        </p>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 4. จัดการห้องพัก */}
                                <AccordionItem value="rooms" id="rooms" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><DoorOpen
                                            className="h-4 w-4 text-primary"/>4. จัดการห้องพัก</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-3 text-sm leading-relaxed text-foreground/90">
                                        <p className="font-mono text-xs text-muted-foreground">/rooms</p>
                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">เพิ่มห้องใหม่</p>
                                            <ol className="list-decimal space-y-1 pl-5">
                                                <li>กดปุ่ม &ldquo;เพิ่มห้องใหม่&rdquo; มุมขวาบน</li>
                                                <li>กรอกหมายเลขห้อง (เช่น 101), ค่าเช่าพื้นฐาน (บาท/เดือน), เลือกสถานะ:
                                                    ว่าง หรือ มีผู้เข้าพักแล้ว
                                                </li>
                                                <li>กด &ldquo;บันทึก&rdquo;</li>
                                            </ol>
                                            <p className="mt-2 text-muted-foreground">
                                                หมายเลขห้องห้ามซ้ำกับห้องที่มีอยู่แล้วในหอเดียวกัน และจำนวนห้องรวมจำกัดตามแผน
                                                (ระหว่างทดลองใช้ฟรีไม่จำกัด)
                                            </p>
                                        </div>
                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">แก้ไข / ลบห้อง</p>
                                            <p>แต่ละแถวมีเมนู &ldquo;⋯&rdquo; → &ldquo;แก้ไข&rdquo; (เปิดฟอร์มเดิมพร้อมข้อมูลเดิม)
                                                หรือ &ldquo;ลบ&rdquo; (มี dialog ยืนยันก่อนเสมอ —
                                                <strong> การลบไม่สามารถย้อนกลับได้</strong>)
                                            </p>
                                        </div>
                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">ค้นหา/กรอง</p>
                                            <ul className="list-disc space-y-1 pl-5">
                                                <li>ค้นหาด้วยหมายเลขห้องที่ช่องค้นหา</li>
                                                <li>กรองตามสถานะ: ทุกสถานะ / มีผู้เช่า / ว่าง</li>
                                                <li>การ์ดสรุปด้านบนแสดง ห้องทั้งหมด/มีผู้เช่า/ว่าง แบบ real-time
                                                    ตามข้อมูลที่กรองแล้ว
                                                </li>
                                            </ul>
                                        </div>
                                        <Alert>
                                            <BedDouble/>
                                            <AlertTitle>ห้องพักคือฐานข้อมูลอ้างอิงหลัก</AlertTitle>
                                            <AlertDescription>
                                                มิเตอร์ ค่าบริการเสริมรายเดือน ค่าใช้จ่ายพิเศษ ล้วนผูกกับห้องที่สร้างไว้ที่นี่
                                                ควรสร้างห้องให้ครบก่อนเริ่มบันทึกมิเตอร์หรือสร้างบิล
                                            </AlertDescription>
                                        </Alert>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 5. บันทึกมิเตอร์น้ำ-ไฟ */}
                                <AccordionItem value="meter" id="meter" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><Gauge
                                            className="h-4 w-4 text-primary"/>5. บันทึกมิเตอร์น้ำ-ไฟ</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-3 text-sm leading-relaxed text-foreground/90">
                                        <p className="font-mono text-xs text-muted-foreground">/meter-record</p>
                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">ขั้นตอนบันทึก</p>
                                            <ol className="list-decimal space-y-1 pl-5">
                                                <li>เลือกเดือน/ปีของรอบที่จะบันทึก (มุมบนของหน้า)</li>
                                                <li>เลือกตัวกรองประเภทมิเตอร์ (ทั้งหมด/น้ำ/ไฟ) และสถานะห้อง
                                                    (ค่าเริ่มต้น: เฉพาะห้อง &ldquo;มีผู้เช่า&rdquo;)
                                                </li>
                                                <li>แต่ละห้องแสดง <strong>เลขมิเตอร์ครั้งก่อน</strong>
                                                    (ดึงมาจากเลขปัจจุบันของรอบก่อนหน้าอัตโนมัติ
                                                    แก้ไขเองได้เฉพาะกรณีบันทึกครั้งแรกหรือค่าที่ดึงมาเป็น 0 เท่านั้น)
                                                    และช่องกรอก<strong> เลขมิเตอร์ปัจจุบัน</strong>
                                                </li>
                                                <li>การ์ดสรุปด้านบนแสดงความคืบหน้า (กี่ห้องจากทั้งหมดที่กรอกครบแล้ว)</li>
                                                <li>กด &ldquo;บันทึก&rdquo; ที่แถบด้านล่าง —
                                                    บันทึกได้เมื่อกรอกอย่างน้อย 1 ห้อง
                                                </li>
                                            </ol>
                                        </div>
                                        <Alert variant="destructive">
                                            <AlertTriangle/>
                                            <AlertTitle>กติกาสำคัญ</AlertTitle>
                                            <AlertDescription>
                                                <p>เลขมิเตอร์ปัจจุบันต้องมากกว่าหรือเท่ากับเลขมิเตอร์ครั้งก่อนเสมอ
                                                    ไม่เช่นนั้นระบบจะไม่ให้บันทึก</p>
                                                <p>ราคาต่อหน่วยน้ำ/ไฟจะดึงจาก Settings &gt;
                                                    อัตราค่าสาธารณูปโภคโดยอัตโนมัติ ไม่ต้องกรอกเองที่หน้านี้</p>
                                            </AlertDescription>
                                        </Alert>
                                        <LockNote>
                                            บันทึกได้เฉพาะเมื่อถึงวันตัดรอบบิล (cutoff day) ของเดือนนั้นแล้วเท่านั้น
                                            (ตั้งค่าที่ Settings &gt; ตั้งค่าใบแจ้งหนี้) ถ้ายังไม่ถึงวันตัดรอบ
                                            ระบบจะแสดงข้อความเตือนและปิดการกรอก และถ้ารอบบิลของเดือนนั้นถูกสร้างไปแล้ว
                                            การบันทึก/แก้ไขมิเตอร์ที่หน้านี้จะถูกล็อก — ต้องไปแก้ผ่านหน้า
                                            &ldquo;ใบแจ้งหนี้&rdquo; → แก้ไขบิลแทน
                                        </LockNote>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 6. ตั้งค่าระบบ */}
                                <AccordionItem value="settings" id="settings" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><Settings
                                            className="h-4 w-4 text-primary"/>6. ตั้งค่าระบบ</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-4 text-sm leading-relaxed text-foreground/90">
                                        <p>ทุกหน้าตั้งค่าเป็น &ldquo;ต้นทาง&rdquo;
                                            ที่ระบบออกบิลจะดึงไปคำนวณอัตโนมัติในทุกรอบถัดไป</p>

                                        <div className="space-y-1">
                                            <p className="mb-1.5 flex items-center gap-2 font-semibold text-foreground"><BedDouble
                                                className="h-4 w-4"/>6.1 ข้อมูลหอพัก <span
                                                className="font-mono text-xs font-normal text-muted-foreground">/settings/information</span>
                                            </p>
                                            <p className="text-muted-foreground">ชื่ออาคาร โลโก้ ที่อยู่ เบอร์ติดต่อ —
                                                ข้อมูลที่แสดงเป็นหัวเอกสารบนใบแจ้งหนี้และรายงานที่พิมพ์/ส่งออก</p>
                                        </div>

                                        <div className="space-y-1">
                                            <p className="mb-1.5 flex items-center gap-2 font-semibold text-foreground"><Receipt
                                                className="h-4 w-4"/>6.2 ตั้งค่าใบแจ้งหนี้ <span
                                                className="font-mono text-xs font-normal text-muted-foreground">/settings/billing-config</span>
                                            </p>
                                            <p className="text-muted-foreground">วันตัดรอบบิล (เช่น 25) +
                                                รูปแบบกระดาษรายงานบิล (แนวตั้ง/แนวนอน) —
                                                ใบแจ้งหนี้ผู้เช่าพิมพ์ A4 แนวตั้ง 2 ใบต่อแผ่นเสมอ</p>
                                            <LockNote>
                                                ค่าวันตัดรอบบิลจะถูกล็อกทันทีที่เคยมีการใช้ออกบิลจริงแล้ว
                                                (ไม่ว่าจะสถานะร่างหรือเผยแพร่แล้ว) เพื่อกันไม่ให้ช่วงวันที่ของบิลเก่าคลาดเคลื่อนย้อนหลัง
                                                — รูปแบบกระดาษยังแก้ไขได้ตามปกติ
                                            </LockNote>
                                        </div>

                                        <div className="space-y-1">
                                            <p className="mb-1.5 flex items-center gap-2 font-semibold text-foreground"><Gauge
                                                className="h-4 w-4"/>6.3 อัตราค่าสาธารณูปโภค <span
                                                className="font-mono text-xs font-normal text-muted-foreground">/settings/utility-rates</span>
                                            </p>
                                            <p className="text-muted-foreground">เลือกประเภท ไฟฟ้า หรือ น้ำประปา +
                                                ราคาต่อหน่วย (฿) + สถานะการทำงาน</p>
                                        </div>

                                        <div className="space-y-1">
                                            <p className="mb-1.5 flex items-center gap-2 font-semibold text-foreground"><DollarSign
                                                className="h-4 w-4"/>6.4 ค่าใช้จ่ายส่วนกลาง <span
                                                className="font-mono text-xs font-normal text-muted-foreground">/settings/common-expenses</span>
                                            </p>
                                            <p className="text-muted-foreground">
                                                ค่าใช้จ่ายคงที่ที่เรียกเก็บ<strong>เต็มจำนวนกับทุกห้อง</strong>ที่ออกบิลในรอบนั้นทุกเดือนโดยไม่มีข้อยกเว้น
                                                (ไม่ใช่การหารเฉลี่ยตามจำนวนห้อง/คน) — กรอกรายการ + ราคา +
                                                สถานะการทำงาน หากต้องการเรียกเก็บไม่เท่ากันต่อห้อง
                                                ให้ใช้ &ldquo;ค่าบริการเสริมรายเดือน&rdquo; หรือ
                                                &ldquo;ค่าใช้จ่ายพิเศษ&rdquo; แทน — หอที่ไม่มีค่าส่วนกลาง กด
                                                &ldquo;หอนี้ไม่เก็บค่าส่วนกลาง&rdquo; ได้เลย
                                            </p>
                                        </div>

                                        <div className="space-y-1">
                                            <p className="mb-1.5 flex items-center gap-2 font-semibold text-foreground"><CalendarDays
                                                className="h-4 w-4"/>6.5 ค่าบริการเสริมรายเดือน <span
                                                className="font-mono text-xs font-normal text-muted-foreground">/settings/room-subscription</span>
                                            </p>
                                            <p className="text-muted-foreground">
                                                รายการที่เรียกเก็บซ้ำทุกเดือน<strong>ต่อห้อง</strong> (เช่น
                                                ค่าที่จอดรถ, อินเทอร์เน็ต) — เลือกห้องพัก + รายการ + ราคา +
                                                สถานะการเรียกเก็บ (ปิดแล้วจะไม่ถูกเรียกเก็บในรอบบิลถัดไป)
                                            </p>
                                            <LockNote>
                                                รายการที่เคยถูกดึงไปออกบิลจริงแล้วจะมีไอคอน 🔒
                                                และแก้ไข/ลบที่หน้านี้ไม่ได้อีก —
                                                ถ้าต้องการหยุดเรียกเก็บหรือตัดออกจากบิลใดบิลหนึ่ง ให้ทำผ่านหน้า
                                                &ldquo;ใบแจ้งหนี้&rdquo; → แก้ไขบิลแทน
                                            </LockNote>
                                        </div>

                                        <div className="space-y-1">
                                            <p className="mb-1.5 flex items-center gap-2 font-semibold text-foreground"><CreditCard
                                                className="h-4 w-4"/>6.6 ค่าใช้จ่ายพิเศษ <span
                                                className="font-mono text-xs font-normal text-muted-foreground">/settings/special-charge</span>
                                            </p>
                                            <p className="text-muted-foreground">
                                                ค่าใช้จ่ายเบ็ดเตล็ดที่เรียกเก็บเฉพาะรอบบิลใดรอบบิลหนึ่งเท่านั้น (เช่น
                                                ค่าซ่อมแซม ค่าปรับ) — เลือกห้องพัก + รายการ
                                                + จำนวนเงิน + วันที่เกิดรายการ (กำหนดว่าจะถูกออกบิลรอบเดือนไหน) +
                                                สถานะการชำระ
                                            </p>
                                            <LockNote>
                                                เช่นเดียวกับค่าบริการเสริมรายเดือน รายการที่เคยถูกดึงไปออกบิลจริงแล้วจะล็อกไว้
                                                (ไอคอน 🔒) แก้ไข/ลบที่หน้านี้ไม่ได้ ต้องแก้ผ่านหน้า
                                                &ldquo;ใบแจ้งหนี้&rdquo; → แก้ไขบิลแทน
                                            </LockNote>
                                        </div>

                                        <div className="space-y-1">
                                            <p className="mb-1.5 flex items-center gap-2 font-semibold text-foreground"><BadgePercent
                                                className="h-4 w-4"/>6.7 ส่วนลด/ส่วนเพิ่ม <span
                                                className="font-mono text-xs font-normal text-muted-foreground">/settings/adjustment</span>
                                            </p>
                                            <p className="text-muted-foreground">
                                                เลือกห้องพัก + รายการ + ประเภท (ส่วนลด / ส่วนเพิ่ม) + จำนวนเงิน +
                                                ช่วงเดือนเริ่มต้น–สิ้นสุดที่มีผล (ค่าเริ่มต้นเดือนสิ้นสุดเปิดไม่มีกำหนด)
                                            </p>
                                            <LockNote>
                                                ล็อกบางส่วน: ถ้าออกบิลไปแล้วถึงเดือนไหน ช่องห้องพัก/รายการ/ประเภท/จำนวนเงิน/เดือนเริ่มต้นจะถูกล็อกแก้ไม่ได้
                                                แต่ <strong>&ldquo;เดือนสิ้นสุด&rdquo; ยังแก้ได้</strong>
                                                (ย่อลงต่ำกว่าเดือนที่ออกบิลไปแล้วไม่ได้) —
                                                ใช้กรณีต้องการหยุดส่วนลด/ส่วนเพิ่มนี้ตั้งแต่เดือนหน้า
                                                ถ้าต้องการเปลี่ยนจำนวนเงินตั้งแต่เดือนถัดไป ให้สร้างรายการใหม่แทน
                                            </LockNote>
                                        </div>

                                        <div className="space-y-1">
                                            <p className="mb-1.5 flex items-center gap-2 font-semibold text-foreground"><QrCode
                                                className="h-4 w-4"/>6.8 ช่องทางการชำระเงิน <span
                                                className="font-mono text-xs font-normal text-muted-foreground">/settings/payment-methods</span>
                                            </p>
                                            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                                                <li><strong>พร้อมเพย์ (QR Code)</strong> —
                                                    ชื่อที่แสดงให้ผู้เช่าเห็น + เลขพร้อมเพย์ (ใช้สร้าง QR
                                                    ยอดเงินในใบแจ้งหนี้อัตโนมัติ)
                                                </li>
                                                <li><strong>โอนผ่านธนาคาร</strong> — ชื่อที่แสดง + ธนาคาร + ชื่อบัญชี +
                                                    เลขบัญชี
                                                </li>
                                            </ul>
                                            <LockNote>
                                                จำกัดสูงสุด 2 ช่องทางต่อหอพัก — เมื่อครบแล้วปุ่ม
                                                &ldquo;เพิ่มช่องทางใหม่&rdquo; จะถูกปิดใช้งาน
                                                ต้องลบช่องทางเดิมก่อนจึงเพิ่มใหม่ได้ สลับ &ldquo;เปิดใช้งาน&rdquo;
                                                เพื่อเลือกว่าช่องทางไหนแสดงบนใบแจ้งหนี้จริง
                                            </LockNote>
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 7. ใบแจ้งหนี้ */}
                                <AccordionItem value="billing" id="billing" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><Receipt
                                            className="h-4 w-4 text-primary"/>7. ระบบใบแจ้งหนี้ <Badge
                                            variant="outline" className="ml-1">หัวใจของระบบ</Badge></span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-4 text-sm leading-relaxed text-foreground/90">
                                        <p className="font-mono text-xs text-muted-foreground">/billing</p>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">7.1 เงื่อนไขก่อนสร้างรอบบิล</p>
                                            <ul className="list-disc space-y-1 pl-5">
                                                <li>สร้างรอบบิลได้เฉพาะเมื่อถึงวันตัดรอบบิลของเดือนนั้นแล้วเท่านั้น
                                                    (เงื่อนไขเดียวกับบันทึกมิเตอร์)
                                                </li>
                                                <li>เลือกสร้างได้ครั้งละ<strong>สูงสุด 100 ห้อง</strong>
                                                    ต่อการสร้าง 1 ครั้ง (ห้องที่เคยออกบิลไปแล้วจะไม่ให้เลือกซ้ำ)
                                                </li>
                                                <li>ลืมออกบิลบางห้อง? ปุ่ม &ldquo;สร้าง Invoice&rdquo;
                                                    ยังแสดงตราบใดที่มีห้องที่ยังไม่ได้ออกบิล —
                                                    เพิ่มเข้ารอบเดิมได้แม้รอบบิลจะเผยแพร่/รับชำระไปแล้ว
                                                </li>
                                            </ul>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">7.2 สร้างรอบบิล (Generate)</p>
                                            <ol className="list-decimal space-y-1 pl-5">
                                                <li>เลือกเดือน/ปีของรอบบิลที่ต้องการ</li>
                                                <li>ระบบแสดงรายการห้อง พร้อมหน่วยน้ำ/ไฟที่ใช้ (คำนวณจากมิเตอร์ที่บันทึกไว้),
                                                    ค่าเช่าพื้นฐาน, จำนวนบริการรายเดือนที่ยังเปิดใช้งานอยู่
                                                </li>
                                                <li>เลือกห้องที่ต้องการออกบิล (ทีละห้อง หรือ
                                                    &ldquo;เลือกทั้งหมด&rdquo; เฉพาะห้องที่ยังไม่เคยออกบิล)
                                                </li>
                                                <li>กดสร้างรอบบิล — ระบบคำนวณและสร้างใบแจ้งหนี้ (สถานะเริ่มต้น
                                                    ร่าง/DRAFT) จาก 6 หมวดหมู่: <strong>ค่าเช่าห้อง, ค่าน้ำ/ไฟ,
                                                        ค่าใช้จ่ายส่วนกลาง, ค่าบริการเสริมรายเดือน,
                                                        ส่วนลด/ส่วนเพิ่ม, ค่าใช้จ่ายพิเศษ</strong>
                                                </li>
                                            </ol>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">7.2.1 นิยามของแต่ละประเภทรายการ</p>
                                            <ul className="list-disc space-y-1.5 pl-5">
                                                <li><strong>ค่าใช้จ่ายส่วนกลาง</strong> —
                                                    ค่าใช้จ่ายคงที่ที่เรียกเก็บทุกเดือนโดยไม่มีข้อยกเว้น
                                                    (เช่น ค่าบำรุงรักษาส่วนกลาง 500 บาท/เดือน)
                                                </li>
                                                <li><strong>ค่าใช้จ่ายพิเศษ</strong> —
                                                    ค่าใช้จ่ายเบ็ดเตล็ดที่เรียกเก็บเฉพาะรอบบิลใดรอบบิลหนึ่งเท่านั้น
                                                    (เช่น ค่าซ่อมลูกบิดประตู 300 บาท เรียกเก็บเฉพาะเดือนนั้น)
                                                </li>
                                                <li><strong>ส่วนลด/ส่วนเพิ่ม</strong> —
                                                    รายการปรับยอดแบบมีวันเริ่มต้น-สิ้นสุดที่กำหนดไว้
                                                    และหมดอายุอัตโนมัติเมื่อครบกำหนด
                                                    (เช่น ส่วนลดโปรโมชั่นค่าห้อง 500 บาท มีผล 1–31 ม.ค.)
                                                </li>
                                                <li><strong>ค่าบริการเสริมรายเดือน</strong> —
                                                    บริการหรือรายการเสริมที่เรียกเก็บทุกรอบบิลต่อเนื่อง
                                                    จนกว่าห้องจะยกเลิกอย่างชัดเจน
                                                    (เช่น ค่าเช่าเราเตอร์ Wi-Fi 150 บาท/เดือน เรียกเก็บทุกเดือนจนกว่าจะคืนอุปกรณ์)
                                                </li>
                                            </ul>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">7.3 ตรวจสอบและเผยแพร่ (Publish)</p>
                                            <ul className="list-disc space-y-1 pl-5">
                                                <li>ขณะบิลยังเป็นร่าง (DRAFT) แก้ไขได้ตามต้องการ</li>
                                                <li>เปิดดูตัวอย่างบิลรายห้องได้ก่อนเผยแพร่จริง</li>
                                                <li>กด &ldquo;เผยแพร่รอบบิล&rdquo; — ยืนยันแล้ว
                                                    ใบแจ้งหนี้ทุกห้องในรอบนั้นจะเปลี่ยนเป็น เผยแพร่แล้ว (PUBLISHED)
                                                    พร้อมกันทั้งหมด
                                                </li>
                                                <li>หรือเผยแพร่ทีละห้อง — เมนู &ldquo;⋯&rdquo; ของห้องที่ยังเป็นร่าง →
                                                    &ldquo;เผยแพร่บิล&rdquo;
                                                </li>
                                            </ul>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">7.4 รับชำระเงิน</p>
                                            <p>จากเมนู &ldquo;⋯&rdquo; ของแต่ละห้อง (เมื่อบิลอยู่ในสถานะเผยแพร่แล้ว):</p>
                                            <ol className="list-decimal space-y-1 pl-5">
                                                <li>เลือก &ldquo;ยืนยันการชำระเงิน&rdquo;</li>
                                                <li>อัปโหลด/ลากวางไฟล์สลิปการโอนเงิน (PNG/JPG ไม่เกิน 10MB —
                                                    บังคับแนบ)
                                                </li>
                                                <li>ตรวจสอบ/แก้ไขจำนวนเงินและวันที่ชำระ (ค่าเริ่มต้นคือยอดเต็มของบิลและวันนี้),
                                                    กรอกหมายเหตุ (ไม่บังคับ)
                                                </li>
                                                <li>กด &ldquo;ยืนยันการชำระเงิน&rdquo; — สถานะบิลเปลี่ยนเป็น
                                                    ชำระแล้ว (PAID)
                                                </li>
                                            </ol>
                                            <p className="mt-2">
                                                ยืนยันชำระเงินทั้งรอบบิลพร้อมกันทุกห้องได้ผ่านปุ่มยืนยันสถานะรวมด้านบน
                                                (แสดงจำนวนใบแจ้งหนี้ที่จะถูกอัปเดตให้เห็นก่อนยืนยัน) —
                                                ถ้าบิลชำระเงินแล้วแต่ต้องแก้สลิปที่แนบผิด ใช้เมนู &ldquo;⋯&rdquo; →
                                                &ldquo;แทนที่สลิป&rdquo; แทน
                                            </p>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">7.5 แก้ไขบิลหลังเผยแพร่</p>
                                            <Alert className="mt-2">
                                                <Lock/>
                                                <AlertTitle>แก้ไขได้ แต่ไม่มีอะไรถูกลบทิ้งจริง</AlertTitle>
                                                <AlertDescription>
                                                    รายการเก่าจะถูกปิดการใช้งาน (ไม่ใช่ลบ) แล้วสร้างรายการใหม่แทน
                                                    ทุกครั้งที่แก้ไขต้อง<strong>ระบุเหตุผลการแก้ไข</strong>
                                                    (บังคับกรอก) — เก็บไว้เป็นหลักฐานตรวจสอบย้อนหลังได้เสมอ
                                                </AlertDescription>
                                            </Alert>
                                            <p className="mt-2">
                                                จากเมนู &ldquo;⋯&rdquo; ของห้อง (ใช้ได้ทั้งบิลสถานะร่างและเผยแพร่แล้ว)
                                                เลือก &ldquo;แก้ไขบิล&rdquo; จะแก้ไขได้ทีละหมวด:
                                            </p>
                                            <Table className="mt-2">
                                                <TableHeader>
                                                    <TableRow>
                                                        <TableHead>หมวด</TableHead>
                                                        <TableHead>แก้ไขได้อย่างไร</TableHead>
                                                    </TableRow>
                                                </TableHeader>
                                                <TableBody>
                                                    <TableRow>
                                                        <TableCell className="align-top font-medium">ค่าน้ำ/ไฟ</TableCell>
                                                        <TableCell className="text-muted-foreground">
                                                            แก้เลขมิเตอร์เก่า/ใหม่ของรายการที่มีอยู่ หรือเพิ่มมิเตอร์ใหม่
                                                            (ห้องละ 1 รายการต่อประเภทต่อรอบบิลเท่านั้น)
                                                        </TableCell>
                                                    </TableRow>
                                                    <TableRow>
                                                        <TableCell className="align-top font-medium">ส่วนลด/ส่วนเพิ่ม</TableCell>
                                                        <TableCell className="text-muted-foreground">
                                                            แก้ไขชื่อ/จำนวนเงินรายการเดิม ทำเครื่องหมายลบ
                                                            หรือเพิ่มรายการใหม่
                                                        </TableCell>
                                                    </TableRow>
                                                    <TableRow>
                                                        <TableCell className="align-top font-medium">ค่าใช้จ่ายพิเศษ</TableCell>
                                                        <TableCell className="text-muted-foreground">
                                                            แก้ไขรายการเดิม หรือเลือก <strong>&ldquo;เลื่อนไปงวดหน้า&rdquo;</strong>
                                                            (ยังอยู่ แค่ย้ายไปเก็บในรอบบิลถัดไป) หรือ
                                                            <strong> &ldquo;ยกเลิกรายการ&rdquo;</strong>
                                                            (ปิดการเรียกเก็บถาวร ไม่ปรากฏในบิลอีก) หรือเพิ่มรายการใหม่
                                                        </TableCell>
                                                    </TableRow>
                                                    <TableRow>
                                                        <TableCell className="align-top font-medium">ค่าบริการเสริมรายเดือน</TableCell>
                                                        <TableCell className="text-muted-foreground">
                                                            แก้ไขรายการเดิม หรือเลือก
                                                            <strong> &ldquo;ลบแค่บิลนี้บิลเดียว&rdquo;</strong>
                                                            (เดือนหน้ายังเรียกเก็บตามปกติ) หรือ
                                                            <strong> &ldquo;ยกเลิกบริการถาวร&rdquo;</strong>
                                                            (ไม่เรียกเก็บอีกตั้งแต่เดือนนี้เป็นต้นไป) หรือเพิ่มรายการใหม่
                                                        </TableCell>
                                                    </TableRow>
                                                </TableBody>
                                            </Table>
                                            <p className="mt-2">กรอกเหตุผลการแก้ไขแล้วกดบันทึก —
                                                ระบบจะคำนวณยอดรวมใหม่ให้อัตโนมัติ</p>
                                        </div>

                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">7.6 แชร์ / พิมพ์ใบแจ้งหนี้</p>
                                            <ul className="list-disc space-y-1 pl-5">
                                                <li><strong>แชร์</strong> — เปิดตัวอย่างบิลรายห้อง กด &ldquo;แชร์&rdquo;
                                                    ระบบสร้างเป็นรูปภาพ (PNG) ส่งผ่าน Web Share API ของอุปกรณ์
                                                    (หรือดาวน์โหลดเป็นไฟล์รูปถ้าอุปกรณ์ไม่รองรับการแชร์)
                                                </li>
                                                <li><strong>พิมพ์</strong> — เมนู &ldquo;⋯&rdquo; →
                                                    &ldquo;พิมพ์ใบแจ้งหนี้&rdquo; เปิดหน้าต่างพิมพ์ของเบราว์เซอร์โดยตรง
                                                    ตามรูปแบบกระดาษที่ตั้งไว้ใน Settings &gt; ตั้งค่าใบแจ้งหนี้
                                                </li>
                                            </ul>
                                        </div>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 8. รายงานบิล */}
                                <AccordionItem value="report" id="report" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><FileBarChart2
                                            className="h-4 w-4 text-primary"/>8. รายงานบิล</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-2 text-sm leading-relaxed text-foreground/90">
                                        <p className="font-mono text-xs text-muted-foreground">/billing/report</p>
                                        <p className="text-muted-foreground">
                                            เข้าถึงจากเมนู &ldquo;ใบแจ้งหนี้&rdquo; ใน Sidebar — กดที่เมนูนี้เพื่อขยายเมนูย่อยแล้วเลือก
                                            &ldquo;รายงานบิล&rdquo;
                                        </p>
                                        <ul className="list-disc space-y-1 pl-5">
                                            <li>เลือกเดือน/ปีที่ต้องการดูสรุป</li>
                                            <li>การ์ดสรุปยอดรวมทั้งรอบบิล (แยกตามสถานะ ร่าง/เผยแพร่แล้ว/ชำระแล้ว)
                                                และแยกตามหมวดค่าใช้จ่าย
                                            </li>
                                            <li>การ์ดรายห้อง (accordion เปิด/ปิดดูรายละเอียดรายการย่อยแต่ละห้องได้)</li>
                                            <li>ปุ่ม <strong>CSV</strong> ส่งออกรายการเป็นไฟล์ตาราง
                                                และปุ่มพิมพ์/PDF ส่งออกรายงานทั้งฉบับ
                                            </li>
                                            <li>พิมพ์ใบแจ้งหนี้แยกรายห้องเดี่ยวได้จากปุ่มพิมพ์ที่การ์ดของห้องนั้นๆ
                                                โดยไม่ต้องพิมพ์ทั้งฉบับ
                                            </li>
                                        </ul>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 9. ประวัติการดำเนินการ */}
                                <AccordionItem value="audit-log" id="audit-log" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><ClipboardList
                                            className="h-4 w-4 text-primary"/>9. ประวัติการดำเนินการ (Audit Log)</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-2 text-sm leading-relaxed text-foreground/90">
                                        <p className="font-mono text-xs text-muted-foreground">/billing/audit-log</p>
                                        <p className="text-muted-foreground">
                                            เข้าถึงจากเมนู &ldquo;ใบแจ้งหนี้&rdquo; ใน Sidebar — กดที่เมนูนี้เพื่อขยายเมนูย่อยแล้วเลือก
                                            &ldquo;ประวัติการดำเนินการ&rdquo;
                                        </p>
                                        <ul className="list-disc space-y-1 pl-5">
                                            <li>เลือกเดือน/ปีของรอบบิลที่ต้องการตรวจสอบย้อนหลัง</li>
                                            <li>แสดง timeline เหตุการณ์ของรอบบิลนั้นทั้งหมดตามลำดับเวลา: สร้างรอบบิล,
                                                เผยแพร่, แก้ไขแต่ละรายการ (พร้อมเหตุผลที่ระบุไว้ตอนแก้),
                                                ยืนยันการชำระเงิน
                                            </li>
                                            <li>ส่งออกเป็น CSV หรือพิมพ์/PDF ได้เช่นเดียวกับหน้ารายงานบิล</li>
                                        </ul>
                                        <p className="text-muted-foreground">
                                            ใช้หน้านี้เมื่อต้องการตรวจสอบว่า &ldquo;ยอดบนบิลห้องนี้ทำไมถึงไม่ตรงกับที่คาด&rdquo;
                                            หรือ &ldquo;ใครเป็นคนแก้ไข และแก้ไขด้วยเหตุผลอะไร&rdquo;
                                        </p>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 10. แผนการใช้งาน */}
                                <AccordionItem value="plan" id="plan" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><Wallet
                                            className="h-4 w-4 text-primary"/>10. แผนการใช้งาน</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-3 text-sm leading-relaxed text-foreground/90">
                                        <p className="font-mono text-xs text-muted-foreground">/settings/plan</p>
                                        <p>
                                            เปิดจากปุ่ม &ldquo;จัดการแผนการใช้งาน&rdquo; ท้ายแถบเมนูซ้าย —
                                            <strong> ซื้อ/ต่ออายุ/อัปเกรดได้เฉพาะเจ้าของ</strong>
                                            สมัครใหม่ได้ทดลองใช้ฟรี 30 วัน (สูงสุด 100 ห้อง)
                                        </p>
                                        <PlanPriceTable plans={plans}/>
                                        <ol className="list-decimal space-y-1 pl-5">
                                            <li>กดปุ่มบนการ์ดแผน (ซื้อ / ต่ออายุเมื่อเหลือไม่เกิน 7 วัน / อัปเกรด
                                                ซึ่งหักส่วนลดจากวันที่เหลือของแผนเดิม) ตรวจยอดแล้วกด
                                                &ldquo;ยืนยันและออกใบสั่งซื้อ&rdquo;
                                            </li>
                                            <li>โอนเงินตามบัญชี/QR พร้อมเพย์ในใบสั่งซื้อ (ยอดล็อกไว้ ใบมีอายุ 3 วัน)</li>
                                            <li>แนบสลิปที่หน้าใบ แล้วรอเจ้าหน้าที่ตรวจสอบ — แจ้งผลทางอีเมล
                                                อนุมัติแล้วแผนมีผลทันที
                                            </li>
                                        </ol>
                                        <LockNote>
                                            เหลือไม่เกิน 3 วันก่อนหมดอายุจะมีแถบเตือนและอีเมลแจ้ง —
                                            แผนที่ชำระเงินมีช่วงผ่อนผัน 3 วันหลังหมดอายุ (ทดลองใช้ไม่มี)
                                            พ้นจากนั้นบัญชีเป็นดูได้อย่างเดียวจนกว่าจะซื้อแผนใหม่ ข้อมูลเดิมไม่ถูกลบ
                                        </LockNote>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 11. หอพักและเจ้าหน้าที่ */}
                                <AccordionItem value="workspaces-users" id="workspaces-users" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><Building2
                                            className="h-4 w-4 text-primary"/>11. หอพักและเจ้าหน้าที่</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-4 text-sm leading-relaxed text-foreground/90">
                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">11.1 พื้นที่ทำงาน (/workspaces)</p>
                                            <ul className="list-disc space-y-1 pl-5">
                                                <li>กดการ์ดเพื่อสลับไปใช้งานหอนั้น — รวมหอของเจ้าของรายอื่นที่เพิ่มคุณเป็นสมาชิก</li>
                                                <li>เจ้าของสร้าง/แก้ไข/ลบหอได้ จำนวนหอจำกัดตามแผน
                                                    หอใหม่ต้องตั้งค่าให้ครบก่อนใช้งานเหมือนหอแรก
                                                </li>
                                                <li>สลับหอในแท็บหนึ่งแล้ว แท็บอื่นที่เปิดค้างไว้ต้องโหลดใหม่ก่อนทำงานต่อ
                                                    กันการบันทึกข้อมูลผิดหอ
                                                </li>
                                            </ul>
                                        </div>
                                        <div>
                                            <p className="mb-1.5 font-semibold text-foreground">11.2 เจ้าหน้าที่ (/users)</p>
                                            <ul className="list-disc space-y-1 pl-5">
                                                <li>กด &ldquo;เพิ่มผู้ใช้&rdquo; กรอกชื่อ/นามสกุล/อีเมล + เลือกบทบาท —
                                                    อีเมลใหม่จะได้รับอีเมลให้ตั้งรหัสผ่าน ส่วนอีเมลที่มีบัญชีอยู่แล้วถูกเพิ่มเข้าหอทันที
                                                </li>
                                                <li>เมนู &ldquo;⋯&rdquo; → เปลี่ยน role หรือลบผู้ใช้ (นำออกจากหอนี้เท่านั้น
                                                    บัญชียังอยู่) — ทำกับบัญชีตัวเองไม่ได้
                                                </li>
                                                <li>จำนวนผู้ใช้จำกัดตามแผน นับรวมทุกหอ (คนเดียวอยู่หลายหอนับ 1 คน)</li>
                                            </ul>
                                        </div>
                                        <Table>
                                            <TableHeader>
                                                <TableRow>
                                                    <TableHead>บทบาท</TableHead>
                                                    <TableHead>ใช้งานได้</TableHead>
                                                </TableRow>
                                            </TableHeader>
                                            <TableBody>
                                                {[
                                                    ["เจ้าของ", "ทุกเมนู รวมจัดการหอพัก เจ้าหน้าที่ และซื้อแผน"],
                                                    ["ผู้ดูแล", "แดชบอร์ด ห้องพัก มิเตอร์ ใบแจ้งหนี้ รายงาน ตั้งค่าระบบ"],
                                                    ["พนักงาน", "แดชบอร์ด และสลับหอพัก"],
                                                ].map((row) => (
                                                    <TableRow key={row[0]}>
                                                        <TableCell>{row[0]}</TableCell>
                                                        <TableCell className="text-muted-foreground">{row[1]}</TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 12. บัญชีของฉัน */}
                                <AccordionItem value="account" id="account" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><UserCircle
                                            className="h-4 w-4 text-primary"/>12. บัญชีผู้ใช้งานส่วนตัว</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-2 text-sm leading-relaxed text-foreground/90">
                                        <p>
                                            เข้าถึงผ่าน <strong>ไอคอนโปรไฟล์มุมขวาบน (TopBar) →
                                            &ldquo;โปรไฟล์การตั้งค่า&rdquo;</strong> (ไปหน้า /settings/profile)
                                        </p>
                                        <ul className="list-disc space-y-1 pl-5">
                                            <li><strong>โปรไฟล์</strong> — แก้ไขชื่อ/นามสกุล/เบอร์โทร/รูปโปรไฟล์ส่วนตัว
                                            </li>
                                            <li><strong>ความปลอดภัย</strong> — เปลี่ยนรหัสผ่านบัญชีของตัวเอง
                                                (อุปกรณ์อื่นที่เข้าสู่ระบบไว้จะถูกออกจากระบบ)
                                            </li>
                                        </ul>
                                        <p className="text-muted-foreground">จากเมนูเดียวกันนี้ยังมีปุ่ม
                                            &ldquo;ออกจากระบบ&rdquo; สำหรับ sign out</p>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 13. ข้อจำกัดปัจจุบัน */}
                                <AccordionItem value="limitations" id="limitations" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><AlertTriangle
                                            className="h-4 w-4 text-[var(--accent-yellow)]"/>13. ข้อจำกัดปัจจุบัน</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-3 text-sm leading-relaxed text-foreground/90">
                                        <p className="text-muted-foreground">สิ่งที่ระบบยังไม่รองรับในตอนนี้:</p>
                                        <Alert variant="destructive">
                                            <AlertTriangle/>
                                            <AlertTitle>ช่องทางสำหรับผู้เช่า</AlertTitle>
                                            <AlertDescription>
                                                ผู้เช่ายังเปิดบิลหรือส่งสลิปเองไม่ได้ — ส่งบิลให้ผู้เช่าด้วยการแชร์รูป/พิมพ์
                                                และแนบสลิปแทนตอนยืนยันการชำระเงิน
                                            </AlertDescription>
                                        </Alert>
                                        <Alert variant="destructive">
                                            <AlertTriangle/>
                                            <AlertTitle>สมัคร/เข้าสู่ระบบด้วย Google, LINE, Facebook</AlertTitle>
                                            <AlertDescription>
                                                ยังไม่มี ใช้อีเมล + รหัสผ่านเท่านั้น
                                            </AlertDescription>
                                        </Alert>
                                        <Alert variant="destructive">
                                            <AlertTriangle/>
                                            <AlertTitle>ชำระค่าแผนรายปี</AlertTitle>
                                            <AlertDescription>
                                                ตอนนี้ซื้อแผนได้ครั้งละ 30 วันเท่านั้น
                                            </AlertDescription>
                                        </Alert>
                                        <Alert variant="destructive">
                                            <AlertTriangle/>
                                            <AlertTitle>ค่าใช้จ่ายส่วนกลางแบบคิดต่อคน</AlertTitle>
                                            <AlertDescription>
                                                คิดได้แบบต่อห้องเท่านั้น (ทุกห้องเก็บยอดเท่ากัน)
                                                ยังไม่มีตัวเลือกคิดตามจำนวนผู้เช่า
                                            </AlertDescription>
                                        </Alert>
                                    </AccordionContent>
                                </AccordionItem>

                                {/* 14. FAQ */}
                                <AccordionItem value="faq" id="faq" className="scroll-mt-24 px-2">
                                    <AccordionTrigger className="text-base font-semibold">
                                        <span className="flex items-center gap-2"><HelpCircle
                                            className="h-4 w-4 text-primary"/>14. คำถามที่พบบ่อย</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-4 text-sm leading-relaxed text-foreground/90">
                                        {[
                                            {
                                                q: "ทำไมบันทึกมิเตอร์ไม่ได้ / ปุ่มถูกปิด (disabled)?",
                                                a: "เพราะยังไม่ถึงวันตัดรอบบิลของเดือนนั้น หรือรอบบิลของเดือนนั้นถูกสร้างไปแล้ว — ถ้าสร้างบิลแล้วต้องแก้เลขมิเตอร์ผ่านหน้า \"ใบแจ้งหนี้\" → แก้ไขบิลแทน",
                                            },
                                            {
                                                q: "ทำไมแก้วันตัดรอบบิลใน Settings ไม่ได้?",
                                                a: "เพราะเคยมีรอบบิลจริงที่ใช้ค่านี้ไปออกบิลแล้ว ระบบล็อกค่านี้ไว้กันบิลเก่าคลาดเคลื่อน",
                                            },
                                            {
                                                q: "บิลออกไปแล้วแต่ตัวเลขผิด แก้ยังไง?",
                                                a: "ไปที่หน้า \"ใบแจ้งหนี้\" เลือกห้องนั้น → เมนู \"⋯\" → \"แก้ไขบิล\" ระบุเหตุผลแล้วแก้ไขได้ตามหมวดหมู่ ไม่ต้องลบบิลทิ้งแล้วสร้างใหม่",
                                            },
                                            {
                                                q: "ทำไมเลือกห้องเพื่อออกบิลไม่ได้บางห้อง?",
                                                a: "ห้องนั้นอาจออกบิลไปแล้วในรอบเดือนนี้ (เลือกซ้ำไม่ได้) หรือเลือกเกิน 100 ห้องต่อการสร้าง 1 ครั้ง",
                                            },
                                            {
                                                q: "ลบห้อง/ลบเจ้าหน้าที่ได้ไหมถ้ากดผิด?",
                                                a: "การลบห้องยืนยันแล้วย้อนกลับไม่ได้ ควรตรวจสอบให้แน่ใจก่อนกดยืนยันเสมอ — ส่วนเจ้าหน้าที่ที่ลบออกจากหอ บัญชียังอยู่ เพิ่มกลับด้วยอีเมลเดิมได้ทันที",
                                            },
                                            {
                                                q: "ทำไมเจ้าหน้าที่ไม่เห็นบางเมนู?",
                                                a: "เมนูแสดงตามบทบาท — พนักงานเห็นแค่แดชบอร์ด ผู้ดูแลไม่เห็นเมนูเจ้าหน้าที่ เจ้าของเปลี่ยนบทบาทได้ที่หน้า \"เจ้าหน้าที่\"",
                                            },
                                            {
                                                q: "ทำไมเพิ่มห้อง/หอ/เจ้าหน้าที่ไม่ได้?",
                                                a: "ถึงขีดจำกัดของแผน หรือแผนหมดอายุแล้ว (บัญชีเป็นดูได้อย่างเดียว) — อัปเกรดหรือต่ออายุแผนที่หน้า \"จัดการแผนการใช้งาน\"",
                                            },
                                        ].map((item) => (
                                            <div key={item.q}>
                                                <p className="mb-1.5 font-semibold text-foreground">{item.q}</p>
                                                <p className="mt-1 text-muted-foreground">{item.a}</p>
                                            </div>
                                        ))}
                                    </AccordionContent>
                                </AccordionItem>
                            </Accordion>
                        </CardContent>
                    </Card>
        </>
    )
}
