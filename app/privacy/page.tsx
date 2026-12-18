import Link from "next/link"
import type {Metadata} from "next"
import {Building2} from "lucide-react"
import {Card, CardContent} from "@/components/ui/card"

export const metadata: Metadata = {
    title: "นโยบายความเป็นส่วนตัว | CodeNormal Dorm",
    description: "นโยบายความเป็นส่วนตัวสำหรับผู้ใช้งานระบบจัดการหอพัก CodeNormal Dorm",
}

const sections = [
    {
        heading: "1. ข้อมูลที่เราเก็บรวบรวม",
        body: [
            "เมื่อท่านสมัครและใช้งานระบบ CodeNormal Dorm เราจะเก็บรวบรวมข้อมูลบัญชีของท่าน (เช่น ชื่อ อีเมล) และข้อมูลหอพักที่ท่านบันทึกเข้าสู่ระบบ " +
            "เช่น ข้อมูลห้องพัก ผู้เช่า มิเตอร์น้ำ-ไฟ และรายการบิล รวมถึงข้อมูลทางเทคนิค เช่น ที่อยู่ IP และ user agent เพื่อวัตถุประสงค์ด้านความปลอดภัย",
        ],
    },
    {
        heading: "2. วัตถุประสงค์ในการใช้ข้อมูล",
        body: [
            "เราใช้ข้อมูลของท่านเพื่อให้บริการระบบจัดการหอพัก คำนวณและออกใบแจ้งหนี้ ยืนยันตัวตนผู้ใช้งาน ป้องกันการใช้งานที่ไม่ได้รับอนุญาต " +
            "และปรับปรุงคุณภาพการให้บริการ เราจะไม่ใช้ข้อมูลของท่านเพื่อวัตถุประสงค์อื่นนอกเหนือจากที่ระบุไว้โดยไม่ได้รับความยินยอม",
        ],
    },
    {
        heading: "3. การจัดเก็บและความปลอดภัยของข้อมูล",
        body: [
            "ข้อมูลของท่านถูกจัดเก็บบนโครงสร้างพื้นฐานของ Supabase ซึ่งมีมาตรการรักษาความปลอดภัยตามมาตรฐานอุตสาหกรรม " +
            "การเข้าสู่ระบบและการเข้าถึงข้อมูลทั้งหมดถูกจำกัดเฉพาะผู้ใช้งานที่ได้รับสิทธิ์ในพื้นที่ทำงาน (workspace) ของตนเองเท่านั้น",
        ],
    },
    {
        heading: "4. การเปิดเผยข้อมูลต่อบุคคลที่สาม",
        body: [
            "เราจะไม่ขายหรือเปิดเผยข้อมูลส่วนบุคคลของท่านให้แก่บุคคลภายนอกเพื่อวัตถุประสงค์ทางการตลาด " +
            "เว้นแต่เป็นการเปิดเผยแก่ผู้ให้บริการที่จำเป็นต่อการดำเนินระบบ (เช่น ผู้ให้บริการฐานข้อมูลหรืออีเมล) หรือตามที่กฎหมายกำหนด",
        ],
    },
    {
        heading: "5. คุกกี้ (Cookies)",
        body: [
            "ระบบใช้คุกกี้ที่จำเป็นสำหรับการยืนยันตัวตนและรักษาสถานะการเข้าสู่ระบบของท่าน หากท่านปิดการใช้งานคุกกี้ " +
            "อาจส่งผลให้บางฟีเจอร์ของระบบไม่สามารถทำงานได้ตามปกติ",
        ],
    },
    {
        heading: "6. สิทธิของเจ้าของข้อมูล",
        body: [
            "ท่านมีสิทธิขอเข้าถึง แก้ไข หรือขอให้ลบข้อมูลส่วนบุคคลของท่านตามที่กฎหมายคุ้มครองข้อมูลส่วนบุคคลกำหนด " +
            "โดยสามารถแก้ไขข้อมูลบางส่วนได้ด้วยตนเองผ่านหน้าตั้งค่าระบบ หรือส่งคำขอทางอีเมล admin@codenormal.com (ดูข้อ 9) " +
            "เราจะดำเนินการตามคำขอภายในระยะเวลาที่กฎหมายกำหนด",
        ],
    },
    {
        heading: "7. ระยะเวลาการเก็บข้อมูล",
        body: [
            "เราจะเก็บรักษาข้อมูลบัญชีและข้อมูลหอพักของท่านไว้ตราบเท่าที่บัญชีของท่านยังใช้งานอยู่ หรือเท่าที่จำเป็นเพื่อปฏิบัติตามภาระผูกพันทางกฎหมายหรือบัญชี " +
            "หากท่านขอยกเลิกบัญชี ข้อมูลจะถูกลบหรือทำให้ไม่สามารถระบุตัวตนได้ตามระยะเวลาที่กำหนด เว้นแต่กฎหมายกำหนดให้ต้องเก็บไว้นานกว่านั้น",
            "ข้อมูลบางประเภทมีระยะเวลาเก็บที่แน่นอนและถูกลบอัตโนมัติเมื่อครบกำหนด: บันทึกการใช้งานเพื่อความปลอดภัย (audit log ซึ่งมีที่อยู่ IP และ user agent) " +
            "เก็บ 365 วัน, บันทึกข้อผิดพลาดของระบบเก็บ 90 วัน, และข้อมูลที่ใช้จำกัดจำนวนครั้งการเข้าสู่ระบบ สมัครสมาชิก หรือขอรีเซ็ตรหัสผ่าน (ซึ่งมีอีเมลหรือที่อยู่ IP) " +
            "เก็บ 48 ชั่วโมง",
            "เพื่อป้องกันการรับสิทธิ์ทดลองใช้ฟรีซ้ำ เราเก็บค่าแฮชของอีเมลที่ยืนยันแล้ว (ย้อนกลับเป็นอีเมลไม่ได้) ไว้เป็นการถาวร แม้บัญชีจะถูกลบไปแล้ว",
        ],
    },
    {
        heading: "8. การเปลี่ยนแปลงนโยบาย",
        body: [
            "เราอาจปรับปรุงนโยบายความเป็นส่วนตัวนี้เป็นครั้งคราวเพื่อให้สอดคล้องกับการให้บริการหรือข้อกำหนดทางกฎหมายที่เปลี่ยนแปลงไป " +
            "โดยจะแจ้งการเปลี่ยนแปลงที่มีนัยสำคัญให้ทราบผ่านระบบหรือช่องทางที่เหมาะสม",
        ],
    },
    {
        heading: "9. ผู้ควบคุมข้อมูลส่วนบุคคลและช่องทางการติดต่อ",
        body: [
            "ผู้ควบคุมข้อมูลส่วนบุคคลของระบบ CodeNormal Dorm คือ นายภัทระ เคียนทอง (Mr. Phattara Kiantong) ในนามแบรนด์ CodeNormal",
            "หากท่านมีข้อสงสัยเกี่ยวกับนโยบายความเป็นส่วนตัวนี้ หรือต้องการใช้สิทธิเกี่ยวกับข้อมูลส่วนบุคคลของท่าน (ขอเข้าถึง แก้ไข ลบ หรือคัดค้านการประมวลผล) " +
            "สามารถติดต่อได้ทางอีเมล admin@codenormal.com",
        ],
    },
]

export default function PrivacyPage() {
    return (
        <div className="relative flex min-h-screen flex-col bg-background">
            <div className="absolute inset-0 -z-10 overflow-hidden">
                <div
                    className="absolute -bottom-1/2 -left-1/2 h-[600px] w-[600px] rounded-full opacity-15"
                    style={{background: "radial-gradient(circle, var(--accent-teal-light) 0%, transparent 70%)"}}
                />
            </div>

            <main className="flex flex-1 justify-center px-4 py-12 sm:px-6 lg:px-8">
                <div className="w-full max-w-3xl">
                    <div className="mb-8 text-center">
                        <Link
                            href="/"
                            className="inline-flex items-center gap-2 text-2xl font-bold text-foreground transition-colors hover:text-primary"
                        >
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary">
                                <Building2 className="h-6 w-6 text-primary-foreground"/>
                            </div>
                            <span><span style={{color: "#cb0032"}}>CodeNormal</span> <span style={{color: "#00cba9"}}>Dorm</span></span>
                        </Link>
                    </div>

                    <Card className="border-border/50 shadow-lg">
                        <CardContent className="space-y-8 p-6 sm:p-8">
                            <div>
                                <h1 className="text-2xl font-bold text-foreground sm:text-3xl">
                                    นโยบายความเป็นส่วนตัว
                                </h1>
                                <p className="mt-2 text-sm text-muted-foreground">
                                    อัปเดตล่าสุด: 6 ตุลาคม 2569
                                </p>
                            </div>

                            <div className="space-y-6">
                                {sections.map((section) => (
                                    <div key={section.heading}>
                                        <h2 className="text-lg font-semibold text-foreground">
                                            {section.heading}
                                        </h2>
                                        <div className="mt-2 space-y-2">
                                            {section.body.map((paragraph, index) => (
                                                <p key={index} className="text-sm leading-relaxed text-muted-foreground">
                                                    {paragraph}
                                                </p>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <p className="border-t border-border pt-6 text-center text-sm text-muted-foreground">
                                อ่านเพิ่มเติมเกี่ยวกับ{" "}
                                <Link href="/terms" className="font-medium text-primary underline hover:text-primary/80">
                                    ข้อกำหนดการให้บริการ
                                </Link>{" "}
                                หรือ{" "}
                                <Link href="/" className="font-medium text-primary underline hover:text-primary/80">
                                    กลับสู่หน้าแรก
                                </Link>
                            </p>
                        </CardContent>
                    </Card>
                </div>
            </main>
        </div>
    )
}
