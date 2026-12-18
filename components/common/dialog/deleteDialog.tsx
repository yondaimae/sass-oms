import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";

export interface DeleteDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    item: { name: string, id: string }
    onConfirm: () => void
    isDeleting: boolean
    // ข้อความเฉพาะกรณี (เช่น ลบบิลร่าง) — ไม่ส่งมาใช้ข้อความลบทั่วไป
    title?: string
    description?: string
}

export default function DeleteDialog({open, onOpenChange, item, onConfirm, isDeleting, title, description}: DeleteDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl sm:w-full">
                <DialogHeader>
                    <DialogTitle>{title ?? 'ยืนยันการลบ'}</DialogTitle>
                    <DialogDescription>
                        {description ?? <>คุณแน่ใจหรือไม่ว่าต้องการลบ &quot;{item.name}&quot;? การดำเนินการนี้ไม่สามารถย้อนกลับได้</>}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter className="flex-col gap-2 sm:flex-row">
                    <Button variant="outline" onClick={() => onOpenChange(false)} className="w-full sm:w-auto"
                            disabled={isDeleting}>
                        ยกเลิก
                    </Button>
                    <Button
                        variant="destructive"
                        className="w-full sm:w-auto"
                        onClick={() => {
                            onConfirm()
                            onOpenChange(false)
                        }}
                        disabled={isDeleting}
                    >
                        {isDeleting ? 'กำลังลบ...' : 'ลบ'}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
