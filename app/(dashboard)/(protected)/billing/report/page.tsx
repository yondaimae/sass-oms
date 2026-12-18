'use client'

import {useEffect, useMemo, useRef, useState} from "react";
import {ChevronsDownUp, ChevronsUpDown, Download, FileText} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Accordion} from "@/components/ui/accordion";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {billingCycleAction} from "@/server/billing/infrastructure/actions/billingCycle.action";
import {billingConfigReadAction} from "@/server/billing/infrastructure/actions/billingConfigRead.action";
import {IResponseBillingCyclePeriod} from "@/server/billing/applications/dto/billingCycle.dto";
import {computeCycleBreakdown} from "@/app/(dashboard)/(protected)/billing/components/billing.types";
import {AuditReportMonthFilterCard} from "@/app/(dashboard)/(protected)/billing/audit-log/components/AuditReportMonthFilterCard";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";
import {BillingReportSummaryCard} from "./components/BillingReportSummaryCard";
import {BillingReportRoomCard} from "./components/BillingReportRoomCard";
import {BillingReportLetterhead} from "./components/BillingReportLetterhead";
import {BillingReportSkeleton} from "./components/BillingReportSkeleton";
import {exportInvoiceItemsToCsv, exportReportToPdf} from "./components/billingReport.export";

export default function BillingReportPage() {
    const [month, setMonth] = useState(() => new Date().getMonth() + 1);
    const [year, setYear] = useState(() => new Date().getFullYear());
    const [cyclePeriod, setCyclePeriod] = useState<IResponseBillingCyclePeriod | null>(null);
    const [isFetch, setIsFetch] = useState(true);
    // ข้อมูล workspace ดึงครั้งเดียวใน app/(dashboard)/layout.tsx อยู่แล้ว ใช้เป็นหัวเอกสารของทั้ง CSV และ PDF
    // ผ่าน context แทนการ fetch เอง (ดู docs/feature/billing/billing-report-letterhead.md)
    const {workSpace} = useDashboardProfile();
    // orientation กระดาษพิมพ์ตาม BillingConfig ของ workspace — ครอบคลุมทั้งพิมพ์ทั้งฉบับและพิมพ์รายห้องเดี่ยว
    // เพราะทั้งคู่ใช้ window.print() บนหน้าเดียวกัน (ดู docs/feature/billing/config-invoice.md)
    const [invoiceOrientation, setInvoiceOrientation] = useState<'PORTRAIT' | 'LANDSCAPE'>('PORTRAIT');

    useEffect(() => {
        async function fetchBillingConfig() {
            const res = await billingConfigReadAction();
            if (isResponseError(res)) return;
            setInvoiceOrientation(res.invoiceOrientation);
        }

        fetchBillingConfig();
    }, []);
    const [openRooms, setOpenRooms] = useState<string[]>([]);
    // ห้องที่กำลังสั่งพิมพ์เดี่ยว (ไม่ใช่ null = single-room print mode) — ควบคุม print:hidden ของการ์ดอื่น +
    // สรุปภาพรวม ไม่กระทบการแสดงผลบนจอเลย (print:hidden มีผลแค่ตอนพิมพ์จริง)
    const [printRoomId, setPrintRoomId] = useState<string | null>(null);

    // เปิดการ์ดห้องเป้าหมายก่อน (เผื่อห้องนั้นกำลังพับอยู่ — AccordionContent unmount ตอนพับ ต้องรอ mount แล้วให้
    // animation ขยายเสร็จก่อนค่อยเปิด print dialog ไม่งั้นเนื้อหาจะโดน overflow-hidden ตัดกลางอนิเมชัน)
    useEffect(() => {
        if (!printRoomId) return;
        const timer = setTimeout(() => window.print(), 250);
        return () => clearTimeout(timer);
    }, [printRoomId]);

    // พิมพ์ทั้งฉบับ (ปุ่ม PDF) — ขยายทุกห้องก่อน (AccordionContent ของห้องที่พับถูก unmount พิมพ์ออกมาแค่หัวการ์ด) แล้วรอ
    // animation เหมือนพิมพ์รายห้อง; ห้องที่เปิดไว้ก่อนพิมพ์เก็บไว้คืนหลัง afterprint ดู docs/fix/billing/billing-report-and-setup-ux.md
    const [isPrintingAll, setIsPrintingAll] = useState(false);
    const openRoomsBeforePrint = useRef<string[] | null>(null);

    useEffect(() => {
        if (!isPrintingAll) return;
        const timer = setTimeout(() => exportReportToPdf(), 250);
        return () => clearTimeout(timer);
    }, [isPrintingAll]);

    // afterprint ยิงทั้งตอนพิมพ์จริงและตอนกด cancel — ใช้ reset single-room mode / คืนการ์ดที่เปิดไว้ก่อนพิมพ์ทั้งฉบับเสมอ
    useEffect(() => {
        const handleAfterPrint = () => {
            setPrintRoomId(null);
            setIsPrintingAll(false);
            if (openRoomsBeforePrint.current) {
                setOpenRooms(openRoomsBeforePrint.current);
                openRoomsBeforePrint.current = null;
            }
        };
        window.addEventListener('afterprint', handleAfterPrint);
        return () => window.removeEventListener('afterprint', handleAfterPrint);
    }, []);

    const handlePrintRoom = (roomId: string) => {
        setOpenRooms((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
        setPrintRoomId(roomId);
    };

    useEffect(() => {
        async function fetchData() {
            const res = await billingCycleAction({
                filter: {cycleMonth: month, cycleYear: year},
                skip: 0,
                take: 1000,
            });
            if (isResponseError(res)) {
                setCyclePeriod(null);
                setIsFetch(false);
                return;
            }
            setCyclePeriod(res);
            setIsFetch(false);
        }

        if (isFetch) fetchData();
    }, [isFetch, month, year]);

    useEffect(() => {
        setIsFetch(true);
    }, [month, year]);

    const breakdown = useMemo(() => computeCycleBreakdown(cyclePeriod), [cyclePeriod]);
    const hasCycle = !!cyclePeriod?.id;
    // export ทั้งรอบเป็นเอกสารที่ส่งต่อได้ — ทำได้เมื่อไม่มีบิลร่างเหลือ (ตัดแถวร่างทิ้งเฉยๆ ยอดสรุปบน PDF จะไม่ตรงกับห้องที่พิมพ์)
    // ดู docs/fix/billing/rate-change-flow.md Rule F
    const draftCount = (cyclePeriod?.invoice ?? []).filter((invoice) => invoice.id && invoice.status === 'DRAFT').length;
    const canExport = hasCycle && draftCount === 0;
    const allRoomKeys = useMemo(
        () => breakdown.invoicedRooms.map((invoice) => invoice.id ?? invoice.roomId),
        [breakdown],
    );

    const handlePrintAll = () => {
        openRoomsBeforePrint.current = openRooms;
        setOpenRooms(allRoomKeys);
        setIsPrintingAll(true);
    };

    const handleMonthChange = (nextMonth: number, nextYear: number) => {
        setMonth(nextMonth);
        setYear(nextYear);
    };

    return (
        // print:min-h-0 — ทับ min-h-screen (min-height:100vh) ตอนพิมพ์ (โดยเฉพาะพิมพ์รายห้องเดี่ยว ที่เนื้อหา
        // ที่เหลือแสดงบนหน้าจอตอนนั้นมีแค่ letterhead + การ์ดห้องเดียว มักสั้นกว่า 1 viewport) ไม่งั้น
        // min-height:100vh จะบังคับให้หน้ากระดาษสูงอย่างน้อย 1 viewport เสมอ ดันเนื้อหาที่ควรพอดี 1 หน้าให้ล้นไป
        // หน้าเปล่าที่ 2 โดยไม่จำเป็น (bug เดียวกับที่เจอใน app/billing/page.tsx — ดู
        // docs/feature/billing/print-invoice-by-room.md)
        <div className="min-h-screen print:min-h-0 bg-background">
            {/* @page เป็น global at-rule ใช้ styled-jsx (scoped style) ไม่ได้ ต้องเป็น <style> ตรงๆ — ครอบคลุม
                ทั้งพิมพ์ทั้งฉบับและพิมพ์รายห้องเดี่ยว เพราะทั้งคู่ใช้ window.print() บนหน้านี้เหมือนกัน */}
            <style>{`@page { size: A4 ${invoiceOrientation === 'LANDSCAPE' ? 'landscape' : 'portrait'}; }`}</style>
                    <BillingReportLetterhead workSpace={workSpace} cyclePeriod={cyclePeriod}/>

                    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between print:hidden">
                        <div>
                            <h1 className="text-2xl font-bold text-foreground md:text-3xl">รายงานบิล</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                ดูรายละเอียดทางการเงินของรอบบิลรายเดือน แยกตามห้อง/รายการ
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <AuditReportMonthFilterCard month={month} year={year} onChange={handleMonthChange}/>
                            <Button
                                variant="outline"
                                disabled={!canExport}
                                onClick={() => exportInvoiceItemsToCsv(cyclePeriod, workSpace)}
                            >
                                <Download className="mr-2 h-4 w-4"/>
                                CSV
                            </Button>
                            <Button
                                variant="outline"
                                disabled={!hasCycle || allRoomKeys.length === 0}
                                onClick={() => setOpenRooms(allRoomKeys)}
                            >
                                <ChevronsUpDown className="mr-2 h-4 w-4"/>
                                ขยายทั้งหมด
                            </Button>
                            <Button
                                variant="outline"
                                disabled={!hasCycle || openRooms.length === 0}
                                onClick={() => setOpenRooms([])}
                            >
                                <ChevronsDownUp className="mr-2 h-4 w-4"/>
                                ย่อทั้งหมด
                            </Button>
                            <Button
                                variant="outline"
                                disabled={!canExport || isPrintingAll}
                                onClick={handlePrintAll}
                            >
                                <FileText className="mr-2 h-4 w-4"/>
                                PDF
                            </Button>
                        </div>
                        {draftCount > 0 && (
                            <p className="text-sm text-muted-foreground print:hidden">
                                มีบิลร่าง {draftCount} ห้อง — export CSV/PDF ได้หลังเผยแพร่หรือลบบิลร่าง
                            </p>
                        )}
                    </div>

                    {isFetch ? (
                        <BillingReportSkeleton/>
                    ) : (
                        <>
                            {/* ซ่อนสรุปภาพรวม (ของทุกห้องรวมกัน) เฉพาะตอนพิมพ์ห้องเดียว — ไม่งั้นยอดรวมทั้งหมดจะสับสนกับ
                                ยอดของห้องที่กำลังพิมพ์ */}
                            <div className={printRoomId ? "print:hidden" : ""}>
                                <BillingReportSummaryCard
                                    cyclePeriod={cyclePeriod}
                                    breakdown={breakdown}
                                    cycleMonth={month}
                                    cycleYear={year}
                                    periodPreview={null}
                                />
                            </div>

                            {hasCycle && (
                                <Accordion
                                    type="multiple"
                                    value={openRooms}
                                    onValueChange={setOpenRooms}
                                    className="mt-6 w-full space-y-3"
                                >
                                    {breakdown.invoicedRooms.map((invoice, index) => {
                                        const roomKey = invoice.id ?? invoice.roomId;
                                        const isLastRoom = index === breakdown.invoicedRooms.length - 1;
                                        return (
                                            <BillingReportRoomCard
                                                key={roomKey}
                                                invoice={invoice}
                                                onPrintRoom={handlePrintRoom}
                                                isHiddenForPrint={printRoomId !== null && printRoomId !== roomKey}
                                                // เส้นคั่นท้ายห้อง — เป็น border-bottom ของการ์ดห้องนั้นเอง (ไม่ใช่ <hr>
                                                // แยก sibling) เพื่อให้ติดอยู่กับท้ายห้องนี้เสมอไม่ว่า page break จะตกตรง
                                                // ไหน — โชว์เฉพาะตอนพิมพ์ทั้งฉบับ (หลายห้องต่อกัน) ไม่ใช่ห้องสุดท้าย และ
                                                // ไม่ใช่ตอนพิมพ์รายห้องเดี่ยว (มีห้องเดียว ไม่ต้องคั่น)
                                                showPrintDivider={!isLastRoom && !printRoomId}
                                            />
                                        );
                                    })}
                                </Accordion>
                            )}
                        </>
                    )}
        </div>
    );
}
