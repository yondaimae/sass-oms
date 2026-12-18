'use client'

import Link from "next/link";
import {t} from "i18next";
import {Copy, Download, QrCode, RotateCcw, Share2, Zap} from "lucide-react";
import {MessageKeyMap} from "@/messages";
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {MeterRecordCommand} from "@/server/meter/applications/dto/meterRecord.dto";
import {UtilitySettingCommand} from "@/server/billing/applications/dto/utilitySetting.dto";
import {IResponseInvoicePreview} from "@/server/billing/applications/dto/invoicePreview.dto";
import {categoryMeta, formatCurrency, formatReading, isSharableInvoiceStatus, monthOptions} from "./billing.types";
import {formatUnitPrice} from "@/server/share/libs/money";
import {ModeBadge} from "./ModeBadge";
import {InvoiceShareImageStatus} from "./useInvoiceShareImage";

// PC (เมาส์) — คัดลอก/ดาวน์โหลดรูปแทนปุ่มแชร์ (docs/fix/billing/share-invoice-image-mobile.md ส่วนเพิ่ม)
export interface DesktopShareProps {
    pasteShortcut: string;
    isCopyFailed: boolean;
    onCopy: () => void;
    onDownload: () => void;
}

interface InvoicePreviewDialogProps {
    previewRoom: {roomId: string; roomNumber: string} | null;
    preview: IResponseInvoicePreview | null;
    isPreviewLoading: boolean;
    // รูปแชร์เตรียมตอนเปิด dialog — กดแชร์ได้เมื่อ ready (docs/fix/billing/share-invoice-image-mobile.md)
    shareImageStatus: InvoiceShareImageStatus;
    // มีค่าเมื่อ browser แชร์ไฟล์ไม่ได้/ปฏิเสธการแชร์ → แสดงรูปให้กดค้างบันทึก
    saveImageUrl: string | null;
    // เดือนของตัวกรองหลักในหน้า — dialog ไม่มีตัวกรองของตัวเอง เพราะ meterRecords/utilitySettings ที่ส่งมาเป็นของเดือนนี้
    // (docs/fix/billing/billing-report-and-setup-ux.md)
    cycleMonth: number;
    cycleYear: number;
    meterRecords: MeterRecordCommand[];
    utilitySettings: UtilitySettingCommand[];
    onClose: () => void;
    onShare: () => void;
    onRetryShareImage: () => void;
    // null = มือถือ (ปุ่มแชร์ปุ่มเดียว)
    desktopShare: DesktopShareProps | null;
    // K9-2 — false = หอยังไม่มีช่องทางชำระเงินที่เปิดใช้ → กล่องเส้นประ + ลิงก์ไปใส่ (เจ้าของเห็นเท่านั้น)
    hasActivePaymentMethod: boolean;
}

export function InvoicePreviewDialog({
    previewRoom,
    preview,
    isPreviewLoading,
    shareImageStatus,
    saveImageUrl,
    cycleMonth,
    cycleYear,
    meterRecords,
    utilitySettings,
    onClose,
    onShare,
    onRetryShareImage,
    desktopShare,
    hasActivePaymentMethod,
}: InvoicePreviewDialogProps) {
    const isPreparing = shareImageStatus !== 'ready' && shareImageStatus !== 'error';
    return (
        <Dialog open={!!previewRoom} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
                <DialogHeader>
                    <div className="flex flex-wrap items-center gap-2">
                        <DialogTitle>ห้อง {previewRoom?.roomNumber}</DialogTitle>
                        {preview && <ModeBadge mode={preview.mode}/>}
                    </div>
                    <p className="pt-1 text-sm text-muted-foreground">
                        รอบบิล {monthOptions.find((m) => m.value === cycleMonth)?.label} {cycleYear}
                    </p>
                </DialogHeader>

                {isPreviewLoading ? (
                    <div className="flex h-32 items-center justify-center">
                        <span className="text-sm text-muted-foreground">กำลังโหลดข้อมูล...</span>
                    </div>
                ) : preview ? (
                    <div className="space-y-3">
                        {preview.mode === 'LIVE_PREVIEW' && (
                            <div className="flex items-center gap-2 rounded-lg bg-orange-50 p-3 text-xs text-orange-700">
                                <Zap className="h-3.5 w-3.5 shrink-0"/>
                                <span>ยอดนี้เป็นการประมาณการ ข้อมูลที่ยังไม่บันทึกจะแสดงเป็น 0</span>
                            </div>
                        )}
                        {!preview.invoice.items || preview.invoice.items.length === 0 ? (
                            <p className="text-center text-sm text-muted-foreground">ไม่มีรายการในบิลนี้</p>
                        ) : preview.invoice.items.map((item, index) => {
                            const meta = categoryMeta[item.category];
                            const Icon = meta.icon;
                            const meterRecord = item.category === "UTILITY"
                                ? meterRecords.find((r) => r.id === item.sourceId)
                                : undefined;
                            const utilityType = meterRecord?.type
                                ?? (item.sourceId === 'ELECTRIC' || item.sourceId === 'WATER' ? item.sourceId : undefined);
                            // ราคาที่คิดจริงอยู่บนเลขมิเตอร์ที่บิลอ้าง — อัตราวันนี้เป็นค่าสำรองของบิลตัวอย่างที่ยังไม่มีเลข (docs/fix/billing/rate-change-flow.md Rule G)
                            const utilitySetting = utilityType
                                ? utilitySettings.find((u) => u.type === utilityType && u.isActive)
                                : undefined;
                            const isNegative = item.amount < 0;
                            const isMuted = item.amount === 0;
                            return (
                                <div key={item.id ?? `${item.category}-${index}`} className="rounded-lg border border-border p-3">
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="flex items-center gap-2">
                                            <Icon className="h-4 w-4 shrink-0 text-muted-foreground"/>
                                            <div>
                                                <p className={`text-sm font-medium ${isMuted ? "text-muted-foreground" : "text-foreground"}`}>
                                                    {item.name}
                                                </p>
                                                <p className="text-xs text-muted-foreground">{meta.label}</p>
                                            </div>
                                        </div>
                                        <span className={`whitespace-nowrap font-mono text-sm font-semibold ${isMuted ? "text-muted-foreground" : isNegative ? "text-destructive" : "text-foreground"}`}>
                                            {isNegative ? "-" : ""}{formatCurrency(Math.abs(item.amount))} บาท
                                        </span>
                                    </div>
                                    {item.category === "UTILITY" && (
                                        <div className="mt-2 grid grid-cols-2 gap-2 rounded-md bg-muted p-2 text-xs text-muted-foreground sm:grid-cols-4">
                                            <div>
                                                <p>เลขครั้งก่อน</p>
                                                <p className="font-mono text-foreground">{formatReading(meterRecord?.prevReading ?? 0)}</p>
                                            </div>
                                            <div>
                                                <p>เลขปัจจุบัน</p>
                                                <p className="font-mono text-foreground">{formatReading(meterRecord?.currReading ?? 0)}</p>
                                            </div>
                                            <div>
                                                <p>หน่วยที่ใช้</p>
                                                <p className="font-mono text-foreground">{formatReading((meterRecord?.currReading ?? 0) - (meterRecord?.prevReading ?? 0))} หน่วย</p>
                                            </div>
                                            <div>
                                                <p>ราคา/หน่วย</p>
                                                <p className="font-mono text-foreground">{formatUnitPrice(meterRecord?.unitPrice ?? utilitySetting?.unitPrice ?? 0)} บาท</p>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        <div className="flex items-center justify-between rounded-lg bg-primary/10 p-3">
                            <span className="text-sm font-semibold text-foreground">ยอดรวมทั้งหมด</span>
                            <span className="text-lg font-bold text-primary">{formatCurrency(preview.invoice.grandTotal)} บาท</span>
                        </div>
                        {!hasActivePaymentMethod && (
                            <div
                                data-testid="owner-payment-placeholder"
                                className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border p-4 text-center text-sm text-muted-foreground"
                            >
                                <QrCode className="h-6 w-6"/>
                                <p>{t(MessageKeyMap.content.paymentSetupOwnerPlaceholder)}</p>
                                <Link href="/settings/payment-methods" className="font-medium text-primary underline-offset-4 hover:underline">
                                    {t(MessageKeyMap.content.paymentSetupOwnerPlaceholderLink)}
                                </Link>
                            </div>
                        )}
                    </div>
                ) : null}

                {preview && !isSharableInvoiceStatus(preview.invoice.status) && (
                    <p className="text-center text-sm text-muted-foreground">แชร์ได้หลังเผยแพร่บิล</p>
                )}
                {/* แชร์ได้เฉพาะบิลที่เผยแพร่แล้ว ดู docs/fix/billing/rate-change-flow.md Rule F */}
                {preview && isSharableInvoiceStatus(preview.invoice.status) && (
                    shareImageStatus === 'error' ? (
                        <Button className="w-full gap-2" variant="outline" onClick={onRetryShareImage}>
                            <RotateCcw className="h-4 w-4"/>สร้างรูปไม่สำเร็จ ลองใหม่
                        </Button>
                    ) : desktopShare ? (
                        <div className="space-y-2">
                            <div className="flex gap-2">
                                <Button className="flex-1 gap-2" disabled={isPreparing} onClick={desktopShare.onCopy}>
                                    {isPreparing
                                        ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>
                                        : <Copy className="h-4 w-4"/>}
                                    {isPreparing ? "กำลังเตรียมรูป..." : "คัดลอกรูป"}
                                </Button>
                                <Button className="flex-1 gap-2" variant="outline" disabled={isPreparing} onClick={desktopShare.onDownload}>
                                    <Download className="h-4 w-4"/>ดาวน์โหลดรูป
                                </Button>
                            </div>
                            <p className="text-center text-xs text-muted-foreground">
                                คัดลอกแล้วไปวางในแชท LINE ด้วย {desktopShare.pasteShortcut}
                            </p>
                            {desktopShare.isCopyFailed && (
                                <p role="alert" className="text-center text-sm text-destructive">
                                    คัดลอกรูปไม่ได้ในเบราว์เซอร์นี้ กด &quot;ดาวน์โหลดรูป&quot; แล้วแนบรูปในแชท LINE แทน
                                </p>
                            )}
                        </div>
                    ) : (
                        <Button className="w-full gap-2" variant="outline" disabled={isPreparing} onClick={onShare}>
                            {isPreparing
                                ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-foreground border-t-transparent"/>
                                : <Share2 className="h-4 w-4"/>}
                            {isPreparing ? "กำลังเตรียมรูป..." : "แชร์ใบแจ้งหนี้"}
                        </Button>
                    )
                )}
                {/* แชร์ไฟล์ไม่ได้ (เช่น in-app browser ของ LINE) — ไม่แชร์เป็นข้อความและไม่สั่งดาวน์โหลดตรง ให้กดค้างบันทึกรูปแทน */}
                {saveImageUrl && (
                    <div className="space-y-2 rounded-lg border border-border p-3">
                        <p className="text-center text-sm font-medium text-foreground">กดค้างเพื่อบันทึกรูป</p>
                        <img src={saveImageUrl} alt={`ใบแจ้งหนี้ห้อง ${previewRoom?.roomNumber ?? ''}`} className="w-full rounded-md"/>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}
