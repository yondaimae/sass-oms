import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from "@/components/ui/dialog";

export const FormDialogMode = {
    ADD: "add",
    EDIT: "edit",
} as const;

export interface FormDialogMetaData {
    add: string,
    edit: string,
}

export type FormDialogMode = (typeof FormDialogMode)[keyof typeof FormDialogMode];

export interface FormDialogProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    children?: React.ReactNode
    mode: FormDialogMode
    title: FormDialogMetaData,
    description: FormDialogMetaData
}

export default function FormDialog({open, onOpenChange, children, mode, title, description}: FormDialogProps) {
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            {/* DialogContent เป็น element เดียวกับที่มี animate-in/zoom-in-95 (transform) ของ Radix — ถ้าให้
            element นี้ overflow-y-auto ด้วย บาง browser จะวัด scrollHeight ผิดระหว่าง/หลัง transform ทำให้
            scrollbar ยาวเกินเนื้อหาจริง (เห็นที่ท้าย dialog เป็นพื้นที่ว่าง) จึงแยก scroll ไปไว้ที่ body wrapper
            ด้านใน (ไม่ถูก transform) แทน — DialogContent เองแค่ cap ความสูงด้วย overflow-hidden */}
            <DialogContent
                className="flex max-h-[90vh] w-[calc(100%-2rem)] max-w-md flex-col overflow-hidden rounded-xl sm:w-full">
                <DialogHeader className="shrink-0">
                    <DialogTitle>
                        {mode === FormDialogMode.ADD ? title.add : title.edit}
                    </DialogTitle>
                    <DialogDescription>
                        {mode === FormDialogMode.ADD ? description.add : description.edit}
                    </DialogDescription>
                </DialogHeader>
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto py-4">
                    {children}
                </div>
            </DialogContent>
        </Dialog>
    )
}
