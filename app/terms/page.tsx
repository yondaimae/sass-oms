import Link from "next/link"
import type {Metadata} from "next"
import {Building2} from "lucide-react"
import {Card, CardContent} from "@/components/ui/card"

export const metadata: Metadata = {
    title: "ข้อกำหนดการให้บริการ | CodeNormal Dorm",
    description: "ข้อกำหนดการให้บริการสำหรับผู้ใช้งานระบบจัดการหอพัก CodeNormal Dorm",
}

const sections = [
    {
        heading: "1. การยอมรับข้อกำหนด",
        body: [
            "การสมัครใช้งานหรือเข้าใช้งานระบบ CodeNormal Dorm ถือว่าท่านได้อ่าน เข้าใจ และยอมรับที่จะปฏิบัติตามข้อกำหนดการให้บริการฉบับนี้ทั้งหมด " +
            "หากท่านไม่ยอมรับข้อกำหนดฉบับนี้ กรุณางดใช้งานระบบ",
        ],
    },
    {
        heading: "2. คำนิยาม",
        body: [
            "\"ระบบ\" หมายถึง แพลตฟอร์มจัดการหอพัก CodeNormal Dorm รวมถึงเว็บแอปพลิเคชันและบริการที่เกี่ยวข้องทั้งหมด",
            "\"ผู้ใช้งาน\" หมายถึง ผู้ดูแลหอพัก เจ้าหน้าที่ หรือบุคคลใดก็ตามที่ได้รับอนุญาตให้เข้าถึงระบบ",
            "\"ข้อมูลหอพัก\" หมายถึง ข้อมูลห้องพัก ผู้เช่า บิล และข้อมูลอื่นใดที่ผู้ใช้งานบันทึกเข้าสู่ระบบ",
        ],
    },
    {
        heading: "3. บัญชีผู้ใช้และความรับผิดชอบ",
        body: [
            "ผู้ใช้งานมีหน้าที่รักษาความลับของรหัสผ่านและข้อมูลบัญชีของตนเอง และต้องรับผิดชอบต่อกิจกรรมทั้งหมดที่เกิดขึ้นภายใต้บัญชีของตน",
            "หากพบการใช้งานบัญชีโดยไม่ได้รับอนุญาต ผู้ใช้งานต้องแจ้งให้ทีมงานทราบโดยทันที",
        ],
    },
    {
        heading: "4. การใช้งานที่อนุญาต",
        body: [
            "ผู้ใช้งานตกลงจะใช้ระบบเพื่อการบริหารจัดการหอพักของตนเองเท่านั้น และจะไม่ใช้ระบบเพื่อวัตถุประสงค์ที่ผิดกฎหมาย " +
            "ละเมิดสิทธิของผู้อื่น หรือพยายามเข้าถึงข้อมูลของผู้ใช้งานรายอื่นโดยไม่ได้รับอนุญาต",
        ],
    },
    {
        heading: "5. การเรียกเก็บเงินและใบแจ้งหนี้",
        body: [
            "ระบบให้บริการเครื่องมือสำหรับคำนวณและออกใบแจ้งหนี้ให้แก่ผู้เช่าตามข้อมูลที่ผู้ใช้งานกำหนดไว้ในระบบ " +
            "ผู้ใช้งานเป็นผู้รับผิดชอบความถูกต้องของข้อมูลที่ใช้ในการคำนวณ (เช่น อัตราค่าเช่า ค่าสาธารณูปโภค และค่าบริการอื่นๆ) แต่เพียงผู้เดียว",
        ],
    },
    {
        heading: "6. ค่าบริการแผนและราคา",
        body: [
            "ราคาแผนที่แสดงในระบบเป็นราคาสุทธิที่ผู้ใช้งานชำระจริง ไม่มีค่าใช้จ่ายอื่นเพิ่มเติม " +
            "และยอดในใบสั่งซื้อที่ออกแล้วจะไม่เปลี่ยนแปลงแม้ราคาแผนจะเปลี่ยนภายหลัง",
            "หากในอนาคต CodeNormal Dorm จดทะเบียนภาษีมูลค่าเพิ่มและมีผลต่อราคาแผน " +
            "เราจะแจ้งให้ผู้ใช้งานทราบล่วงหน้าผ่านระบบหรืออีเมลก่อนการเปลี่ยนแปลงราคาใดๆ มีผล",
        ],
    },
    {
        heading: "7. การยกเลิกและการคืนเงิน",
        body: [
            "ผู้ใช้งานทดลองใช้บริการได้ฟรี 30 วันก่อนชำระเงิน จึงไม่มีการคืนเงินกรณีเปลี่ยนใจหลังชำระแล้ว ผู้ใช้งานยกเลิกได้ทุกเมื่อโดยไม่ต่ออายุ และใช้งานต่อได้จนครบระยะเวลาที่ชำระไว้",
            "ผู้ให้บริการจะคืนเงินเต็มจำนวนในกรณี (1) ชำระซ้ำหรือเกินยอด (2) ชำระแล้วแต่ผู้ให้บริการไม่อนุมัติการชำระ (3) ซื้อแผนผิดและแจ้งภายใน 7 วันโดยยังไม่ได้ใช้สิทธิ์ของแผนนั้น และจะคืนเงินตามสัดส่วนหรือขยายระยะเวลาใช้งาน หากบริการใช้งานไม่ได้ต่อเนื่องเกิน 3 วันอันเนื่องจากผู้ให้บริการ",
            "ขอคืนเงินได้ทางอีเมลหรือ LINE ที่ระบุไว้ ผู้ให้บริการจะโอนเงินคืนเข้าบัญชีที่ใช้ชำระภายใน 7 วันทำการหลังยืนยันคำขอ",
        ],
    },
    {
        heading: "8. ทรัพย์สินทางปัญญา",
        body: [
            "ระบบ โลโก้ และส่วนประกอบซอฟต์แวร์ทั้งหมดเป็นทรัพย์สินของ CodeNormal Dorm ห้ามคัดลอก ทำซ้ำ หรือดัดแปลงโดยไม่ได้รับอนุญาตเป็นลายลักษณ์อักษร",
        ],
    },
    {
        heading: "9. การจำกัดความรับผิด",
        body: [
            "ระบบให้บริการในลักษณะ \"ตามสภาพที่เป็นอยู่\" CodeNormal Dorm จะไม่รับผิดชอบต่อความเสียหายทางอ้อม การสูญเสียรายได้ " +
            "หรือความเสียหายใดๆ ที่เกิดจากการใช้งานหรือไม่สามารถใช้งานระบบได้ เท่าที่กฎหมายอนุญาต",
        ],
    },
    {
        heading: "10. การระงับหรือยกเลิกบัญชี",
        body: [
            "CodeNormal Dorm ขอสงวนสิทธิ์ในการระงับหรือยกเลิกบัญชีผู้ใช้งานที่ละเมิดข้อกำหนดฉบับนี้ โดยจะแจ้งให้ทราบล่วงหน้าตามความเหมาะสม",
        ],
    },
    {
        heading: "11. การเปลี่ยนแปลงข้อกำหนด",
        body: [
            "CodeNormal Dorm อาจปรับปรุงข้อกำหนดการให้บริการนี้เป็นครั้งคราว โดยจะแจ้งการเปลี่ยนแปลงที่มีนัยสำคัญให้ผู้ใช้งานทราบผ่านระบบหรือช่องทางที่เหมาะสม " +
            "การใช้งานระบบต่อไปหลังการเปลี่ยนแปลงถือว่าท่านยอมรับข้อกำหนดฉบับปรับปรุงแล้ว",
        ],
    },
    {
        heading: "12. ช่องทางการติดต่อ",
        body: [
            "CodeNormal Dorm ให้บริการโดย นายภัทระ เคียนทอง (Mr. Phattara Kiantong) ในนามแบรนด์ CodeNormal",
            "หากมีข้อสงสัยเกี่ยวกับข้อกำหนดการให้บริการฉบับนี้ ท่านสามารถติดต่อได้ทางอีเมล admin@codenormal.com หรือ LINE @594qkekh",
        ],
    },
]

export default function TermsPage() {
    return (
        <div className="relative flex min-h-screen flex-col bg-background">
            <div className="absolute inset-0 -z-10 overflow-hidden">
                <div
                    className="absolute -top-1/2 -right-1/2 h-[800px] w-[800px] rounded-full opacity-20"
                    style={{background: "radial-gradient(circle, var(--primary-light) 0%, transparent 70%)"}}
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
                                    ข้อกำหนดการให้บริการ
                                </h1>
                                <p className="mt-2 text-sm text-muted-foreground">
                                    อัปเดตล่าสุด: 23 พฤศจิกายน 2569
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
                                <Link href="/privacy" className="font-medium text-primary underline hover:text-primary/80">
                                    นโยบายความเป็นส่วนตัว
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
