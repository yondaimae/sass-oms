'use client'

import {useEffect, useMemo, useRef, useState} from "react";
import {AlertTriangle, Sparkles} from "lucide-react";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";
import {t} from "i18next";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {handleActionResponse} from "@/server/share/libs/handleActionResponse";
import {MessageKeyMap} from "@/messages";

import {MeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";
import {meterRecordListAction} from "@/server/meter/infrastructure/actions/meterRecordList.action";
import {RoomSubscriptionCommand} from "@/server/billing/applications/dto/roomSubscription.dto";
import {UtilitySettingCommand} from "@/server/billing/applications/dto/utilitySetting.dto";
import {IResponseBillingCyclePeriod, IResponseInvoiceDetail} from "@/server/billing/applications/dto/billingCycle.dto";
import {billingCycleAction} from "@/server/billing/infrastructure/actions/billingCycle.action";
import {
    billingCyclePeriodPreviewAction
} from "@/server/billing/infrastructure/actions/billingCyclePeriodPreview.action";
import {billingCyclePublishAction} from "@/server/billing/infrastructure/actions/billingCyclePublish.action";
import {billingCycleMarkPaidAction} from "@/server/billing/infrastructure/actions/billingCycleMarkPaid.action";
import {invoiceBatchCreateAction} from "@/server/billing/infrastructure/actions/invoiceBatchCreate.action";
import {invoicePublishAction} from "@/server/billing/infrastructure/actions/invoicePublish.action";
import {invoiceDeleteAction} from "@/server/billing/infrastructure/actions/invoiceDelete.action";
import {billingCycleDeleteAction} from "@/server/billing/infrastructure/actions/billingCycleDelete.action";
import {billingCycleStaleDraftReadAction} from "@/server/billing/infrastructure/actions/billingCycleStaleDraftRead.action";
import {invoiceStaleDraftRecreateAction} from "@/server/billing/infrastructure/actions/invoiceStaleDraftRecreate.action";
import DeleteDialog from "@/components/common/dialog/deleteDialog";
import {invoicePreviewAction} from "@/server/billing/infrastructure/actions/invoicePreview.action";
import {IResponseInvoicePreview} from "@/server/billing/applications/dto/invoicePreview.dto";
import {IResponsePaymentMethod} from "@/server/billing/applications/dto/paymentMethod.dto";
import {useDashboardProfile} from "@/components/dashboard/dashboard-profile-context";

import {
    EditInvoiceData,
    isSharableInvoiceStatus,
    MAX_ROOMS_PER_GENERATION,
    RoomBillingData,
    sortActivePaymentMethods,
} from "./billing.types";
import {shouldShowGenerateBar} from "../billingGenerateBar";
import {CycleFilterCard} from "./CycleFilterCard";
import {CycleSummaryCard} from "./CycleSummaryCard";
import {BillingRoomList} from "./BillingRoomList";
import {MonthRatesSummary} from "./MonthRatesSummary";
import {StaleDraftBanner} from "./StaleDraftBanner";
import {BillingCycleSkeleton} from "./BillingCycleSkeleton";
import {InvoicePreviewDialog} from "./InvoicePreviewDialog";
import {CycleSummaryDialog} from "./CycleSummaryDialog";
import {GlobalActionDialog} from "./GlobalActionDialog";
import {PaymentInfoAlert} from "./PaymentInfoAlert";
import {ConfirmPaymentDialog} from "./ConfirmPaymentDialog";
import {ReplaceSlipDialog} from "./ReplaceSlipDialog";
import {MarkPaidWithoutSlipDialog} from "./MarkPaidWithoutSlipDialog";
import {EditInvoiceDialog} from "./EditInvoiceDialog";
import {copyImageToClipboard, downloadImageFile, InvoiceShareSource, startFileShare} from "./invoiceShareImage";
import {useShareEnvironment} from "./useShareEnvironment";
import {useInvoiceShareImage} from "./useInvoiceShareImage";
import {TenantInvoicePrintSheet} from "./TenantInvoicePrintSheet";
import {PrintAllInvoicesDialog} from "./PrintAllInvoicesDialog";
import {buildTenantInvoice, selectInvoicesToPrint, TenantInvoiceView} from "./tenantInvoiceView";
import {isCycleOpen} from "@/server/share/libs/billingMonth";

export interface BillingPageClientProps {
    initialRoomSubscriptions: RoomSubscriptionCommand[];
    initialBillingConfig: { cutOffDay: number; invoiceOrientation: 'PORTRAIT' | 'LANDSCAPE' } | null;
    initialUtilitySettings: UtilitySettingCommand[];
    initialMeterRecords: MeterRecordCommand[];
    initialPaymentMethods: IResponsePaymentMethod[];
    initialCycleMonth: number;
    initialCycleYear: number;
}

export function BillingPageClient({
    initialRoomSubscriptions,
    initialBillingConfig,
    initialUtilitySettings,
    initialMeterRecords,
    initialPaymentMethods,
    initialCycleMonth,
    initialCycleYear,
}: BillingPageClientProps) {
    // ข้อมูล workspace ดึงครั้งเดียวใน app/(dashboard)/layout.tsx อยู่แล้ว ใช้เป็นหัวใบแจ้งหนี้ผ่าน context
    // แทนการ fetch เอง
    const {workSpace: workspaceProfile, hasPermission} = useDashboardProfile();
    const canDeleteDraft = hasPermission('delete_billing');

    // ---- Static data — fetch ทำที่ page.tsx (Server Component) แล้วส่งมาเป็น initial props ทั้งหมด ไม่มี
    // client-side fetch อีกต่อไป (ดู docs/feature/billing/server-render-billing-static-data.md) ----
    const [roomSubscriptions] = useState(initialRoomSubscriptions);
    const [billingConfig] = useState(initialBillingConfig);
    const [utilitySettings] = useState(initialUtilitySettings);
    const [meterRecords, setMeterRecords] = useState(initialMeterRecords);
    const [paymentMethods] = useState(() => sortActivePaymentMethods(initialPaymentMethods));

    // ---- Cycle-specific data ----
    const [cyclePeriod, setCyclePeriod] = useState<IResponseBillingCyclePeriod | null>(null);
    const [isCycleFetch, setIsCycleFetch] = useState(true);
    const [periodPreview, setPeriodPreview] = useState<{ startDate: Date; endDate: Date } | null>(null);

    // ---- Filter state ----
    const [searchQuery, setSearchQuery] = useState("");
    // เดือนเริ่มต้นเลือกที่ page.tsx ตามวันตัดรอบ (1 พ.ย. ต.ค. ยังไม่ออกบิล → ต.ค.) ดู docs/fix/billing/record-and-bill-after-cutoff.md R4
    const [cycleMonth, setCycleMonth] = useState(initialCycleMonth);
    const [cycleYear, setCycleYear] = useState(initialCycleYear);

    // ---- Selection state ----
    const [selectedRoomIds, setSelectedRoomIds] = useState<Set<string>>(new Set());
    const [isGenerating, setIsGenerating] = useState(false);

    // ---- Global action state ----
    const [isGlobalActionModalOpen, setIsGlobalActionModalOpen] = useState(false);
    const [isGlobalActing, setIsGlobalActing] = useState(false);

    // ---- Cycle summary modal state ----
    const [isSummaryModalOpen, setIsSummaryModalOpen] = useState(false);

    // ---- Invoice preview state ----
    const [previewRoom, setPreviewRoom] = useState<{ roomId: string; roomNumber: string } | null>(null);
    const [preview, setPreview] = useState<IResponseInvoicePreview | null>(null);
    const [isPreviewLoading, setIsPreviewLoading] = useState(false);
    const [isPreviewFetch, setIsPreviewFetch] = useState(false);
    // แชร์ไฟล์ไม่ได้/ถูกปฏิเสธ → แสดงรูปให้กดค้างบันทึก (docs/fix/billing/share-invoice-image-mobile.md)
    const [isSaveImageOpen, setIsSaveImageOpen] = useState(false);
    // PC (เมาส์) คัดลอก/ดาวน์โหลดรูปแทนปุ่มแชร์ — คัดลอกไม่ได้แสดงข้อความใต้ปุ่ม (ส่วนเพิ่มของ doc เดียวกัน)
    const [isCopyFailed, setIsCopyFailed] = useState(false);

    // ---- Print state — ใบแจ้งหนี้ผู้เช่าสร้างจากรอบบิลที่โหลดอยู่แล้ว ไม่ต้อง fetch preview เพิ่ม (ทีละห้องและทั้งรอบใช้
    // เลย์เอาต์เดียวกัน) ดู docs/feature/billing/tenant-print-invoice.md ----
    const [printInvoices, setPrintInvoices] = useState<TenantInvoiceView[] | null>(null);
    const [isPrintAllOpen, setIsPrintAllOpen] = useState(false);

    // ---- Dialog state ----
    const [confirmPaymentData, setConfirmPaymentData] = useState<{
        roomId: string; roomNumber: string; invoiceId: string; invoiceAmount: number;
    } | null>(null);
    const [markPaidWithoutSlipData, setMarkPaidWithoutSlipData] = useState<{
        roomNumber: string; invoiceId: string; invoiceAmount: number;
    } | null>(null);
    const [replaceSlipData, setReplaceSlipData] = useState<{
        roomId: string; roomNumber: string; invoiceId: string;
    } | null>(null);
    const [editInvoiceData, setEditInvoiceData] = useState<EditInvoiceData | null>(null);
    const [deleteDraftTarget, setDeleteDraftTarget] = useState<{ kind: 'invoice' | 'cycle'; id: string; name: string } | null>(null);
    const [isDeletingDraft, setIsDeletingDraft] = useState(false);
    // บิลร่างที่ใช้ข้อมูลเก่า (server คำนวณใหม่แล้วไม่ตรง) — docs/fix/billing/rate-change-flow.md Rule E/H
    const [staleInvoiceIds, setStaleInvoiceIds] = useState<string[]>([]);
    const [isRecreatingStale, setIsRecreatingStale] = useState(false);

    // ---- Effects ----

    // Cycle data — refetches when triggered (after mutation or filter change)
    useEffect(() => {
        if (!isCycleFetch) return;

        async function fetchCycle() {
            const [res, staleRes] = await Promise.all([
                billingCycleAction({
                    filter: {cycleMonth, cycleYear},
                    skip: 0,
                    take: 1000,
                }),
                billingCycleStaleDraftReadAction({cycleMonth, cycleYear}),
            ]);
            if (!isResponseError(res)) setCyclePeriod(res);
            setStaleInvoiceIds(isResponseError(staleRes) ? [] : staleRes.staleInvoiceIds);

            // ยังไม่มีรอบบิลจริงสำหรับเดือนนี้ — ขอ preview ช่วงวันที่ที่จะถูกใช้จริงตอน generate
            // (คำนวณจาก cutOffDay + endDate ของรอบล่าสุด อาจไม่ตรงกับเดือนปฏิทินที่เลือก)
            if (!isResponseError(res) && !res.id) {
                const previewRes = await billingCyclePeriodPreviewAction({cycleMonth, cycleYear});
                setPeriodPreview(!isResponseError(previewRes)
                    ? {startDate: new Date(previewRes.startDate), endDate: new Date(previewRes.endDate)}
                    : null);
            } else {
                setPeriodPreview(null);
            }

            setIsCycleFetch(false);
        }

        fetchCycle();
    }, [isCycleFetch, cycleMonth, cycleYear]);

    // Reset selection and refetch cycle when filter changes
    const isMounted = useRef(false);
    useEffect(() => {
        setSelectedRoomIds(new Set());
        if (isMounted.current) setIsCycleFetch(true);
        isMounted.current = true;
    }, [cycleMonth, cycleYear]);

    // Invoice preview fetch
    useEffect(() => {
        if (previewRoom) setIsPreviewFetch(true);
    }, [previewRoom, cycleMonth, cycleYear]);

    useEffect(() => {
        if (!isPreviewFetch || !previewRoom) return;

        async function fetchPreview() {
            setIsPreviewLoading(true);
            const res = await invoicePreviewAction({
                roomId: previewRoom!.roomId,
                month: cycleMonth,
                year: cycleYear
            });
            if (!isResponseError(res)) setPreview(res);
            setIsPreviewLoading(false);
            setIsPreviewFetch(false);
        }

        fetchPreview();
    }, [isPreviewFetch, previewRoom, cycleMonth, cycleYear]);

    // รอใบแจ้งหนี้ mount ใน DOM ก่อนค่อยสั่งพิมพ์ (window.print() เห็นเฉพาะสิ่งที่ render แล้ว)
    useEffect(() => {
        if (!printInvoices) return;
        const timer = setTimeout(() => window.print(), 100);
        return () => clearTimeout(timer);
    }, [printInvoices]);

    // afterprint ยิงทั้งตอนพิมพ์จริงและตอนกด cancel — reset state กลับเป็นปกติเสมอ (pattern เดียวกับ
    // app/billing/report/page.tsx)
    useEffect(() => {
        const handleAfterPrint = () => setPrintInvoices(null);
        window.addEventListener('afterprint', handleAfterPrint);
        return () => window.removeEventListener('afterprint', handleAfterPrint);
    }, []);

    // ---- Derived state ----

    const existingCycle = cyclePeriod?.id && cyclePeriod.status ? cyclePeriod : undefined;
    const existingCycleId = existingCycle?.id;

    const cycleInvoices = useMemo(
        () => (cyclePeriod?.invoice ?? []).filter((inv) => inv.status !== undefined),
        [cyclePeriod],
    );

    const invoiceByRoomId = useMemo<Map<string, IResponseInvoiceDetail>>(() => {
        const map = new Map<string, IResponseInvoiceDetail>();
        cyclePeriod?.invoice.forEach((inv) => {
            if (inv.id) map.set(inv.roomId, inv);
        });
        return map;
    }, [cyclePeriod]);

    // รูปแชร์เตรียมตอนเปิด dialog ของบิลที่แชร์ได้เท่านั้น (Rule F ของ rate-change-flow.md) — ไม่ใช่ตอนกดแชร์
    // ดู docs/fix/billing/share-invoice-image-mobile.md
    const shareSource = useMemo<InvoiceShareSource | null>(() => {
        const invoice = previewRoom ? invoiceByRoomId.get(previewRoom.roomId) : undefined;
        if (!previewRoom || !invoice || !cyclePeriod || !isSharableInvoiceStatus(invoice.status)) return null;
        return {
            invoice,
            cyclePeriod,
            workSpace: workspaceProfile ?? {name: 'หอพัก'},
            paymentMethods,
            roomNumber: previewRoom.roomNumber,
        };
    }, [previewRoom, invoiceByRoomId, cyclePeriod, workspaceProfile, paymentMethods]);
    const shareImage = useInvoiceShareImage(shareSource);
    const {isDesktop, isMac} = useShareEnvironment();
    const pasteShortcut = isMac ? '⌘+V' : 'Ctrl+V';

    const staleRoomIds = useMemo(() => {
        const stale = new Set(staleInvoiceIds);
        return new Set((cyclePeriod?.invoice ?? []).filter((inv) => inv.id && stale.has(inv.id)).map((inv) => inv.roomId));
    }, [cyclePeriod, staleInvoiceIds]);

    const roomBillingData = useMemo<RoomBillingData[]>(() => {
        return (cyclePeriod?.invoice ?? []).map((inv) => {
            const water = inv.meter.find((m) => m.type === 'WATER');
            const electric = inv.meter.find((m) => m.type === 'ELECTRIC');
            return {
                id: inv.roomId,
                roomNumber: inv.roomName,
                baseRent: inv.baseRent,
                waterUsage: water ? water.currentMeter - water.previousMeter : null,
                electricUsage: electric ? electric.currentMeter - electric.previousMeter : null,
                activeSubscriptionCount: roomSubscriptions.filter((s) => s.roomId === inv.roomId && s.isActive).length,
                invoiceTotalAmount: inv.status ? inv.grandTotal : null,
                invoiceStatus: inv.status ?? null,
                ...(inv.roomState ? {roomState: inv.roomState} : {}),
            };
        });
    }, [cyclePeriod, roomSubscriptions]);

    const filteredRooms = useMemo(() => {
        const keyword = searchQuery.trim().toLowerCase();
        return keyword ? roomBillingData.filter((r) => r.roomNumber.toLowerCase().includes(keyword)) : roomBillingData;
    }, [roomBillingData, searchQuery]);

    const eligibleIds = useMemo(
        () => new Set(roomBillingData.filter((r) => r.invoiceStatus === null).map((r) => r.id)),
        [roomBillingData],
    );

    // เดือนที่เลือกเปิดตั้งแต่วันตัดรอบของเดือนนั้น — กติกาเดียวกับ server ดู docs/fix/billing/record-and-bill-after-cutoff.md
    const cutoffDay = billingConfig?.cutOffDay ?? 25;
    const isBillingWindowOpen = isCycleOpen(cutoffDay, cycleMonth, cycleYear, new Date());
    const selectedCount = selectedRoomIds.size;
    const isOverLimit = selectedCount > MAX_ROOMS_PER_GENERATION;
    const readyRoomCount = roomBillingData.filter((r) => r.waterUsage !== null && r.electricUsage !== null).length;
    const canGenerate = isBillingWindowOpen && !isGenerating && selectedCount > 0 && !isOverLimit;
    const allEligibleSelected = eligibleIds.size > 0 && [...eligibleIds].every((id) => selectedRoomIds.has(id));

    // ---- Handlers ----

    const handleSelectAll = (checked: boolean) => {
        setSelectedRoomIds(checked ? new Set([...eligibleIds]) : new Set());
    };

    const handleToggleRoom = (roomId: string, checked: boolean) => {
        setSelectedRoomIds((prev) => {
            const next = new Set(prev);
            if (checked) next.add(roomId); else next.delete(roomId);
            return next;
        });
    };

    const handleOpenPreview = (roomId: string, roomNumber: string) => {
        setPreview(null);
        setIsSaveImageOpen(false);
        setIsCopyFailed(false);
        setPreviewRoom({roomId, roomNumber});
        setIsPreviewFetch(true);
    };

    const handleClosePreview = () => {
        setPreviewRoom(null);
        setIsSaveImageOpen(false);
        setIsCopyFailed(false);
        setPreview(null);
        setIsPreviewFetch(false);
    };

    const toTenantInvoices = (invoices: IResponseInvoiceDetail[]) =>
        cyclePeriod ? invoices.map((invoice) => buildTenantInvoice(invoice, cyclePeriod)) : [];

    // พิมพ์ได้เฉพาะบิลที่เผยแพร่แล้ว (เมนูถูกซ่อนอยู่แล้ว — กันชั้นที่สอง) ดู docs/fix/billing/rate-change-flow.md Rule F
    const handleOpenPrint = (roomId: string) => {
        const invoice = invoiceByRoomId.get(roomId);
        if (!invoice || !isSharableInvoiceStatus(invoice.status)) return;
        setPrintInvoices(toTenantInvoices([invoice]));
    };

    const handlePrintAll = (invoices: IResponseInvoiceDetail[]) => {
        setIsPrintAllOpen(false);
        setPrintInvoices(toTenantInvoices(invoices));
    };

    // กดแชร์ → share() ทันทีด้วยรูปที่เตรียมไว้ ไม่มี await คั่น (user activation ของมือถือช้าหมดก่อนรูปเสร็จ)
    const handleShareInvoice = () => {
        if (!shareImage.image) return; // ปุ่ม disabled อยู่แล้วระหว่างเตรียมรูป
        const started = startFileShare(shareImage.image.file, () => setIsSaveImageOpen(true));
        if (!started) setIsSaveImageOpen(true);
    };

    // PC: คัดลอกด้วยรูปที่เตรียมไว้ ทันทีใน click (Safari บน Mac ต้องอยู่ใน user gesture)
    const handleCopyImage = () => {
        if (!shareImage.image) return;
        setIsCopyFailed(false);
        copyImageToClipboard(shareImage.image.file).then(
            () => toast.success(`คัดลอกรูปแล้ว ไปที่แชท LINE แล้วกด ${pasteShortcut} เพื่อวาง`),
            () => setIsCopyFailed(true),
        );
    };

    const handleDownloadImage = () => {
        if (shareImage.image) downloadImageFile(shareImage.image.file);
    };

    const handleOpenMarkPaidWithoutSlip = (room: RoomBillingData) => {
        const invoice = invoiceByRoomId.get(room.id);
        if (!invoice?.id) return;
        setMarkPaidWithoutSlipData({roomNumber: room.roomNumber, invoiceId: invoice.id, invoiceAmount: room.invoiceTotalAmount ?? 0});
    };

    const handleOpenConfirmPayment = (room: RoomBillingData) => {
        const invoice = invoiceByRoomId.get(room.id);
        if (!invoice?.id) return;
        setConfirmPaymentData({
            roomId: room.id,
            roomNumber: room.roomNumber,
            invoiceId: invoice.id,
            invoiceAmount: room.invoiceTotalAmount ?? 0,
        });
    };

    // เผยแพร่ invoice ทีละใบ (DRAFT → PUBLISHED) โดยไม่แตะ cycle เลย — เติม path ให้ invoice ที่ถูกสร้างเข้ารอบ
    // ที่ publish/paid ไปแล้ว (ดู docs/feature/billing/allow-publish-single-invoice.md) เมื่อสำเร็จแล้ว invoice
    // จะกลายเป็น PUBLISHED ใช้งาน "ยืนยันการชำระเงิน" (ConfirmPaymentDialog) ได้ปกติเหมือน invoice ใบอื่น
    const handlePublishInvoice = async (room: RoomBillingData) => {
        const invoice = invoiceByRoomId.get(room.id);
        if (!invoice?.id) return;
        try {
            const res = await invoicePublishAction(invoice.id);
            if (isResponseError(res)) {
                toast.error(t(res.message));
                return;
            }
            toast.success('เผยแพร่บิลสำเร็จ');
            setIsCycleFetch(true);
        } catch {
            toast.error(t(MessageKeyMap.error.common));
        }
    };

    // แทนเฉพาะบิลร่างที่เก่าด้วยบิลที่คำนวณใหม่ — server หาบิลเก่าเอง (docs/fix/billing/rate-change-flow.md Rule H)
    const handleRecreateStale = async () => {
        setIsRecreatingStale(true);
        try {
            const res = await invoiceStaleDraftRecreateAction({cycleMonth, cycleYear});
            if (isResponseError(res)) {
                toast.error(t(res.message));
                return;
            }
            toast.success(`สร้างบิลร่างใหม่ ${res.recreatedCount} ห้อง`);
            setIsCycleFetch(true);
        } catch {
            toast.error(t(MessageKeyMap.error.common));
        } finally {
            setIsRecreatingStale(false);
        }
    };

    // ลบบิลร่าง (รายห้อง / ทั้งรอบ) แล้วสร้างใหม่จากค่าตั้งที่แก้แล้ว — docs/fix/billing/draft-bill-delete-and-recreate.md
    const handleConfirmDeleteDraft = async () => {
        if (!deleteDraftTarget) return;
        setIsDeletingDraft(true);
        try {
            if (deleteDraftTarget.kind === 'invoice') {
                const res = await invoiceDeleteAction({id: deleteDraftTarget.id});
                if (isResponseError(res)) {
                    toast.error(t(res.message));
                    return;
                }
                toast.success(t(res.cycleDeleted
                    ? MessageKeyMap.content.draftInvoiceDeletedWithCycle
                    : MessageKeyMap.content.draftInvoiceDeleted));
            } else {
                const res = await billingCycleDeleteAction(deleteDraftTarget.id);
                if (isResponseError(res)) {
                    toast.error(t(res.message));
                    return;
                }
                toast.success(t(MessageKeyMap.content.draftCycleDeleted));
            }
            setIsCycleFetch(true);
        } catch {
            toast.error(t(MessageKeyMap.error.common));
        } finally {
            setIsDeletingDraft(false);
            setDeleteDraftTarget(null);
        }
    };

    const handleOpenReplaceSlip = (room: RoomBillingData) => {
        const invoice = invoiceByRoomId.get(room.id);
        if (!invoice?.id) return;
        setReplaceSlipData({roomId: room.id, roomNumber: room.roomNumber, invoiceId: invoice.id});
    };

    // เรียกใหม่หลังแก้ไขบิลสำเร็จ — reviseCorrection() สร้าง MeterReading แถวใหม่ (id ใหม่) เสมอ
    // ถ้าไม่ refetch ที่นี่ meterRecords ในเครื่องจะเก่า ทำให้เปิดแก้ไขบิลรอบถัดไปหา sourceId ใหม่ไม่เจอ
    const refetchMeterRecords = async () => {
        const res = await meterRecordListAction({skip: 0, take: 1000});
        if (!isResponseError(res)) setMeterRecords(res.data);
    };

    // แก้ไขบิล — รองรับ METER/UTILITY (update เท่านั้น) และ ADJUSTMENT/SPECIAL_CHARGE/SUBSCRIPTION
    // (update/create/delete) ดู docs/feature/billing/edit-invoice-adjustment.md,
    // edit-invoice-special-charge.md, edit-invoice-room-subscription.md — จับคู่ InvoiceItem
    // (category: UTILITY) กับ MeterRecord ปัจจุบันผ่าน sourceId เพื่อดึงเลขมิเตอร์เก่า/ใหม่มาแสดง; category
    // อื่นไม่ต้อง fetch แหล่งข้อมูลเพิ่ม — เครื่องหมายของ InvoiceItem.amount บอก type อยู่แล้ว (ลบ = DISCOUNT,
    // บวก = SURCHARGE) ตรงกับสูตรที่ billingCalculation.service ใช้ตอนสร้าง item นี้ขึ้นมา
    const handleOpenEditInvoice = (room: RoomBillingData) => {
        const invoice = invoiceByRoomId.get(room.id);
        if (!invoice?.id) return;

        const meterItems = invoice.invoiceItems
            .filter((item) => item.category === 'UTILITY' && item.isActive && item.sourceId)
            .map((item) => {
                const meterRecord = meterRecords.find((m) => m.id === item.sourceId);
                if (!meterRecord || !item.id) return null;
                return {
                    invoiceItemId: item.id,
                    type: meterRecord.type,
                    label: meterRecord.type === 'WATER' ? 'ค่าน้ำประปา' : 'ค่าไฟฟ้า',
                    prevReading: meterRecord.prevReading,
                    currReading: meterRecord.currReading,
                    amount: item.amount,
                    // มีเลข active ของห้อง/ประเภทนี้ในเดือนก่อนหน้า → เลขครั้งก่อนมาจากเลขนั้น (Rule D ของ docs/fix/meter/meter-reading-correction.md)
                    isFirstReading: !meterRecords.some((m) => m.isActive !== false && m.roomId === meterRecord.roomId && m.type === meterRecord.type
                        && m.cycleYear * 100 + m.cycleMonth < meterRecord.cycleYear * 100 + meterRecord.cycleMonth),
                };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);

        const adjustmentItems = invoice.invoiceItems
            .filter((item) => item.category === 'ADJUSTMENT' && item.isActive && item.id)
            .map((item) => ({
                invoiceItemId: item.id as string,
                name: item.name,
                amount: Math.abs(item.amount),
                type: item.amount < 0 ? 'DISCOUNT' as const : 'SURCHARGE' as const,
            }));

        const specialChargeItems = invoice.invoiceItems
            .filter((item) => item.category === 'SPECIAL_CHARGE' && item.isActive && item.id)
            .map((item) => ({
                invoiceItemId: item.id as string,
                description: item.name,
                amount: item.amount,
            }));

        const subscriptionItems = invoice.invoiceItems
            .filter((item) => item.category === 'SUBSCRIPTION' && item.isActive && item.id)
            .map((item) => ({
                invoiceItemId: item.id as string,
                name: item.name,
                amount: item.amount,
            }));

        setEditInvoiceData({
            roomId: room.id,
            roomNumber: room.roomNumber,
            invoiceId: invoice.id,
            baseRent: invoice.baseRent,
            meterItems,
            adjustmentItems,
            specialChargeItems,
            subscriptionItems,
        });
    };

    const handleGenerate = async () => {
        if (!canGenerate) return;
        setIsGenerating(true);
        try {
            const result = await invoiceBatchCreateAction({
                cycleMonth,
                cycleYear,
                roomIds: Array.from(selectedRoomIds),
            });
            if (isResponseError(result)) {
                toast.error(t(result.message));
                return;
            }
            toast.success("สร้าง Invoice สำเร็จ");
            setSelectedRoomIds(new Set());
            setIsCycleFetch(true);
        } catch {
            toast.error(t(MessageKeyMap.error.common));
        } finally {
            setIsGenerating(false);
        }
    };

    const handleGlobalChangeStatus = async () => {
        if (!existingCycleId || !existingCycle) return;
        setIsGlobalActing(true);
        try {
            const response = existingCycle.status === 'DRAFT'
                ? await billingCyclePublishAction(existingCycleId)
                : await billingCycleMarkPaidAction(existingCycleId);
            handleActionResponse(response, () => {
                setIsGlobalActionModalOpen(false);
                setIsCycleFetch(true);
            }, "อัปเดตสถานะสำเร็จ", undefined, true);
        } catch {
            toast.error(t(MessageKeyMap.error.common));
        } finally {
            setIsGlobalActing(false);
        }
    };

    // ---- Render ----
    return (
        // print:min-h-0 — ทับ min-h-screen (min-height:100vh) ตอนพิมพ์ เพราะตอนพิมพ์ UI เดิมทั้งหมดถูกซ่อน
        // (print:hidden) เหลือแค่ TenantInvoicePrintSheet — ถ้าไม่ทับ min-height:100vh จะบังคับให้หน้ากระดาษ
        // สูงอย่างน้อย 1 viewport เสมอ ดันเนื้อหาที่ควรพอดี 1 หน้าให้ล้นไปหน้าเปล่าที่ 2 โดยไม่จำเป็น
        <div className="min-h-screen print:min-h-0 bg-background">
            {/* @page เป็น global at-rule ใช้ styled-jsx (scoped style) ไม่ได้ ต้องเป็น <style> ตรงๆ — ดู
                docs/feature/billing/config-invoice.md */}
            {/* ใบแจ้งหนี้ผู้เช่าเป็น A5 × 2 บน A4 แนวตั้งเสมอ — ค่าแนวกระดาษใน settings ใช้กับรายงานเท่านั้น (D3) */}
            <style>{`@page { size: A4 portrait; margin: 0; }`}</style>
            {/* UI เดิมทั้งหมดของหน้านี้ครอบด้วย print:hidden ก้อนเดียว (แทนที่จะไล่แปะทีละจุดแบบ
                /billing/report เพราะหน้านี้ซับซ้อนกว่ามาก) — เนื้อหาที่พิมพ์จริงคือ TenantInvoicePrintSheet ด้านล่าง
                เท่านั้น ดู docs/feature/billing/print-invoice-by-room.md */}
            <div className="print:hidden">
                    <div className="mb-6" data-tour="billing-header">
                        <h1 className="text-2xl font-bold text-foreground md:text-3xl">สร้างรอบบิล</h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            เลือกห้องที่ต้องการออก Invoice แล้วกดสร้าง (สูงสุด {MAX_ROOMS_PER_GENERATION} ห้องต่อครั้ง)
                        </p>
                    </div>

                    {!isBillingWindowOpen && billingConfig && (
                        <div
                            className="mb-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
                            <AlertTriangle className="h-4 w-4 shrink-0"/>
                            <span>
                                ยังไม่ถึงวันที่อนุญาตให้ออกบิล — เปิดให้ออกบิลได้ตั้งแต่วันที่{" "}
                                <strong>{billingConfig.cutOffDay}</strong> ของเดือน
                            </span>
                        </div>
                    )}

                    {/* K9-3 — ไม่มีช่องทางชำระเงินที่เปิดใช้ (owner decision 4, 6) — paymentMethods = เฉพาะที่เปิดใช้ (sortActivePaymentMethods) */}
                    {paymentMethods.length === 0 && <PaymentInfoAlert/>}

                    <CycleFilterCard
                        searchQuery={searchQuery}
                        onSearchChange={setSearchQuery}
                        cycleMonth={cycleMonth}
                        onMonthChange={setCycleMonth}
                        cycleYear={cycleYear}
                        onYearChange={setCycleYear}
                    />

                    {isCycleFetch ? (
                        <BillingCycleSkeleton/>
                    ) : (
                        <>
                            <StaleDraftBanner staleCount={staleRoomIds.size} isRecreating={isRecreatingStale}
                                              onRecreate={handleRecreateStale}/>
                            <MonthRatesSummary rows={cyclePeriod?.invoice ?? []} className="mb-4"/>
                            <CycleSummaryCard
                                cyclePeriod={cyclePeriod}
                                cycleMonth={cycleMonth}
                                cycleYear={cycleYear}
                                periodPreview={periodPreview}
                                selectedCount={selectedCount}
                                readyRoomCount={readyRoomCount}
                                cycleInvoiceCount={cycleInvoices.length}
                                isOverLimit={isOverLimit}
                                onOpenGlobalAction={() => setIsGlobalActionModalOpen(true)}
                                onOpenSummary={() => setIsSummaryModalOpen(true)}
                                canDeleteCycle={canDeleteDraft}
                                onDeleteCycle={() => existingCycleId && setDeleteDraftTarget({kind: 'cycle', id: existingCycleId, name: ''})}
                                hasStaleDraft={staleRoomIds.size > 0}
                                canPrintAll={selectInvoicesToPrint(cyclePeriod, {includePaid: true}).length > 0}
                                onPrintAll={() => setIsPrintAllOpen(true)}
                            />

                            <BillingRoomList
                                filteredRooms={filteredRooms}
                                selectedRoomIds={selectedRoomIds}
                                eligibleIds={eligibleIds}
                                allEligibleSelected={allEligibleSelected}
                                cycleMonth={cycleMonth}
                                cycleYear={cycleYear}
                                onSelectAll={handleSelectAll}
                                onToggleRoom={handleToggleRoom}
                                onOpenPreview={handleOpenPreview}
                                onOpenConfirmPayment={handleOpenConfirmPayment}
                                onOpenMarkPaidWithoutSlip={handleOpenMarkPaidWithoutSlip}
                                onOpenReplaceSlip={handleOpenReplaceSlip}
                                onOpenEditInvoice={handleOpenEditInvoice}
                                onOpenPrint={handleOpenPrint}
                                onPublishInvoice={handlePublishInvoice}
                                staleRoomIds={staleRoomIds}
                                canDeleteDraft={canDeleteDraft}
                                onDeleteDraftInvoice={(room) => {
                                    const invoice = invoiceByRoomId.get(room.id);
                                    if (invoice?.id) setDeleteDraftTarget({kind: 'invoice', id: invoice.id, name: room.roomNumber});
                                }}
                            />
                        </>
                    )}

                    {shouldShowGenerateBar(eligibleIds.size) && (
                        <div
                            className="fixed inset-x-0 bottom-0 border-t border-border bg-card p-4 sm:static sm:mt-6 sm:border-t-0 sm:bg-transparent sm:p-0 lg:pl-64">
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:pl-0">
                                <div className="hidden text-sm text-muted-foreground sm:block">
                                    เลือก <span className="font-medium text-foreground">{selectedCount}</span> ห้อง
                                    {!isBillingWindowOpen && billingConfig && (
                                        <span
                                            className="ml-2 text-amber-600">· เปิดออกบิลวันที่ {billingConfig.cutOffDay} ของเดือน</span>
                                    )}
                                </div>
                                <Button
                                    size="lg"
                                    onClick={handleGenerate}
                                    disabled={!canGenerate}
                                    className="w-full bg-primary text-primary-foreground hover:bg-[var(--primary-hover)] sm:w-auto"
                                >
                                    {isGenerating ? (
                                        <>
                                            <span
                                                className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>
                                            กำลังสร้าง Invoice...
                                        </>
                                    ) : (
                                        <><Sparkles className="mr-2 h-4 w-4"/>สร้าง Invoice ({selectedCount} ห้อง)</>
                                    )}
                                </Button>
                            </div>
                        </div>
                    )}
                    <div className="h-20 sm:hidden"/>

            <GlobalActionDialog
                open={isGlobalActionModalOpen}
                onOpenChange={setIsGlobalActionModalOpen}
                cycleStatus={existingCycle?.status}
                invoiceCount={cycleInvoices.length}
                isActing={isGlobalActing}
                onAction={handleGlobalChangeStatus}
                showNoPaymentWarning={paymentMethods.length === 0}
            />

            <PrintAllInvoicesDialog
                open={isPrintAllOpen}
                onOpenChange={setIsPrintAllOpen}
                cyclePeriod={cyclePeriod}
                onPrint={handlePrintAll}
            />

            <CycleSummaryDialog
                open={isSummaryModalOpen}
                onOpenChange={setIsSummaryModalOpen}
                cyclePeriod={cyclePeriod}
                cycleMonth={cycleMonth}
                cycleYear={cycleYear}
                periodPreview={periodPreview}
            />

            {confirmPaymentData && (
                <ConfirmPaymentDialog
                    data={confirmPaymentData}
                    onClose={() => setConfirmPaymentData(null)}
                    onSuccess={() => setIsCycleFetch(true)}
                />
            )}

            {markPaidWithoutSlipData && (
                <MarkPaidWithoutSlipDialog
                    data={markPaidWithoutSlipData}
                    onClose={() => setMarkPaidWithoutSlipData(null)}
                    onSuccess={() => setIsCycleFetch(true)}
                />
            )}

            {replaceSlipData && (
                <ReplaceSlipDialog
                    data={replaceSlipData}
                    onClose={() => setReplaceSlipData(null)}
                    onSuccess={() => setIsCycleFetch(true)}
                />
            )}

            {editInvoiceData && (
                <EditInvoiceDialog
                    data={editInvoiceData}
                    onClose={() => setEditInvoiceData(null)}
                    onSuccess={() => {
                        setIsCycleFetch(true);
                        refetchMeterRecords();
                    }}
                />
            )}

            <DeleteDialog
                open={deleteDraftTarget !== null}
                onOpenChange={(open) => {
                    if (!open && !isDeletingDraft) setDeleteDraftTarget(null);
                }}
                item={{id: deleteDraftTarget?.id ?? '', name: deleteDraftTarget?.name ?? ''}}
                onConfirm={handleConfirmDeleteDraft}
                isDeleting={isDeletingDraft}
                title={deleteDraftTarget?.kind === 'cycle'
                    ? t(MessageKeyMap.content.draftCycleDeleteTitle)
                    : `${t(MessageKeyMap.content.draftInvoiceDeleteTitle)} (${deleteDraftTarget?.name ?? ''})`}
                description={t(deleteDraftTarget?.kind === 'cycle'
                    ? MessageKeyMap.content.draftCycleDeleteDescription
                    : MessageKeyMap.content.draftInvoiceDeleteDescription)}
            />

            <InvoicePreviewDialog
                previewRoom={previewRoom}
                preview={preview}
                isPreviewLoading={isPreviewLoading}
                shareImageStatus={shareImage.status}
                saveImageUrl={isSaveImageOpen ? shareImage.image?.dataUrl ?? null : null}
                cycleMonth={cycleMonth}
                cycleYear={cycleYear}
                meterRecords={meterRecords}
                utilitySettings={utilitySettings}
                onClose={handleClosePreview}
                onShare={handleShareInvoice}
                onRetryShareImage={shareImage.retry}
                desktopShare={isDesktop
                    ? {pasteShortcut, isCopyFailed, onCopy: handleCopyImage, onDownload: handleDownloadImage}
                    : null}
                hasActivePaymentMethod={paymentMethods.length > 0}
            />
            </div>

            {printInvoices && (
                <TenantInvoicePrintSheet
                    invoices={printInvoices}
                    workSpace={workspaceProfile ?? {name: 'หอพัก'}}
                    paymentMethods={paymentMethods}
                />
            )}
        </div>
    );
}
