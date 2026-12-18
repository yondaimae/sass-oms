'use client'

import {Banknote, CreditCard, Eye, MoreHorizontal, Pencil, Printer, RefreshCcw, Send, Share2, Trash2} from "lucide-react";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {Button} from "@/components/ui/button";
import {isSharableInvoiceStatus} from "./billing.types";
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from "@/components/ui/dropdown-menu";

interface RoomActionsMenuProps {
    invoiceStatus: 'DRAFT' | 'PUBLISHED' | 'PAID' | null;
    onConfirmPayment: () => void;
    onMarkPaidWithoutSlip: () => void;
    onReplaceSlip: () => void;
    onShare: () => void;
    onEditInvoice: () => void;
    onPrint: () => void;
    onPublishInvoice: () => void;
    onDeleteDraftInvoice: () => void;
    // มี permission delete_billing — ลบได้เฉพาะบิลร่าง (docs/fix/billing/draft-bill-delete-and-recreate.md)
    canDeleteDraft: boolean;
    // บิลร่างที่ใช้ข้อมูลเก่า เผยแพร่ไม่ได้ (server กันอีกชั้น) — docs/fix/billing/rate-change-flow.md Rule E
    isStale?: boolean;
}

export function RoomActionsMenu({
                                    invoiceStatus,
                                    onConfirmPayment,
                                    onMarkPaidWithoutSlip,
                                    onReplaceSlip,
                                    onShare,
                                    onEditInvoice,
                                    onPrint,
                                    onPublishInvoice,
                                    onDeleteDraftInvoice,
                                    canDeleteDraft,
                                    isStale = false,
                                }: RoomActionsMenuProps) {
    const isPublished = isSharableInvoiceStatus(invoiceStatus);
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                    <MoreHorizontal className="h-4 w-4"/>
                    <span className="sr-only">Actions</span>
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                {invoiceStatus === 'PUBLISHED' && (
                    <DropdownMenuItem onClick={onConfirmPayment} className="gap-2">
                        <CreditCard className="h-4 w-4"/>ยืนยันการชำระเงิน
                    </DropdownMenuItem>
                )}
                {/* เงินสด / ผ่อนชำระที่ได้รับครบแล้ว — ห้องเดียว (docs/fix/billing/confirm-payment-full-amount.md Rule F) */}
                {invoiceStatus === 'PUBLISHED' && (
                    <DropdownMenuItem onClick={onMarkPaidWithoutSlip} className="gap-2">
                        <Banknote className="h-4 w-4"/>ทำเครื่องหมายว่าชำระแล้ว (ไม่มีสลิป)
                    </DropdownMenuItem>
                )}
                {/* บิลร่างแก้ที่ต้นทางแล้วลบ + สร้างใหม่ — แก้ที่บิลได้หลังเผยแพร่เท่านั้น (docs/fix/billing/draft-removals-and-charge-month.md) */}
                {invoiceStatus === 'PUBLISHED' && (
                    <DropdownMenuItem onClick={onEditInvoice} className="gap-2">
                        <Pencil className="h-4 w-4"/>แก้ไขบิล
                    </DropdownMenuItem>
                )}
                {invoiceStatus === 'DRAFT' && (
                    <DropdownMenuItem onClick={onPublishInvoice} disabled={isStale} className="gap-2">
                        <Send className="h-4 w-4"/>เผยแพร่บิล{isStale && ' (ข้อมูลเก่า)'}
                    </DropdownMenuItem>
                )}
                {invoiceStatus === 'PAID' && (
                    <DropdownMenuItem onClick={onReplaceSlip} className="gap-2">
                        <RefreshCcw className="h-4 w-4"/>แทนที่สลิป
                    </DropdownMenuItem>
                )}
                {/* แชร์/พิมพ์ได้เฉพาะบิลที่เผยแพร่แล้ว — บิลร่างยังผ่าน guard บิลเก่าตอนเผยแพร่ไม่ได้ จึงดูตัวอย่างได้อย่างเดียว
                    ดู docs/fix/billing/rate-change-flow.md Rule F */}
                {isPublished ? (
                    <>
                        <DropdownMenuItem onClick={onShare} className="gap-2">
                            <Share2 className="h-4 w-4"/>แชร์ใบแจ้งหนี้
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={onPrint} className="gap-2">
                            <Printer className="h-4 w-4"/>พิมพ์ใบแจ้งหนี้
                        </DropdownMenuItem>
                    </>
                ) : (
                    <DropdownMenuItem onClick={onShare} className="gap-2">
                        <Eye className="h-4 w-4"/>ดูตัวอย่างบิล
                    </DropdownMenuItem>
                )}
                {invoiceStatus === 'DRAFT' && canDeleteDraft && (
                    <DropdownMenuItem onClick={onDeleteDraftInvoice} className="gap-2 text-destructive focus:text-destructive">
                        <Trash2 className="h-4 w-4"/>{t(MessageKeyMap.content.draftInvoiceDeleteMenu)}
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
