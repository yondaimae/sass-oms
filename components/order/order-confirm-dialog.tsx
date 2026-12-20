"use client"

import {t} from "i18next"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {buttonVariants} from "@/components/ui/button"
import {MessageKeyMap} from "@/messages"

interface OrderConfirmDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    title: string
    description: string
    confirmLabel: string
    destructive?: boolean
    busy: boolean
    onConfirm: () => void
}

// B4 — ยืนยันก่อนยกเลิก (กติกา 9) / ลบถาวร (กติกา 9b) — ปุ่มยืนยันบอกผลชัด ("ยกเลิกออเดอร์" / "ลบถาวร")
export function OrderConfirmDialog({open, onOpenChange, title, description, confirmLabel, destructive = false, busy, onConfirm}: OrderConfirmDialogProps) {
    return (
        <AlertDialog open={open} onOpenChange={onOpenChange}>
            <AlertDialogContent className="w-[calc(100%-2rem)] max-w-md rounded-xl sm:w-full">
                <AlertDialogHeader>
                    <AlertDialogTitle>{title}</AlertDialogTitle>
                    <AlertDialogDescription>{description}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="flex-col gap-2 sm:flex-row">
                    <AlertDialogCancel disabled={busy}>{t(MessageKeyMap.content.orderEntryKeep)}</AlertDialogCancel>
                    <AlertDialogAction disabled={busy} className={destructive ? buttonVariants({variant: "destructive"}) : undefined} onClick={onConfirm}>
                        {confirmLabel}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )
}
