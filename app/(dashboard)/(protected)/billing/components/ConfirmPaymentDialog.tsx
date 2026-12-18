'use client'

import {useMemo, useState} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {z} from "zod";
import {CreditCard, Upload, X} from "lucide-react";
import {toast} from "sonner";
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {SLIP_BUCKET, SLIP_FOLDER} from "@/server/share/constants/storageBuckets";
import {storageUploadAction} from "@/server/storage/infrastructure/actions/storageUpload.action";
import {invoiceConfirmPaymentAction} from "@/server/billing/infrastructure/actions/invoiceConfirmPayment.action";
import {useFormAction} from "@/hooks/useFormAction";
import {validateFileSize} from "@/server/share/libs/helper";
import {formatCurrency} from "./billing.types";

const MAX_SLIP_SIZE_MB = 10;

// Phase 1 ไม่รับชำระบางส่วน: ยอดต้อง ≥ ยอดบิล (เทียบระดับสตางค์ เหมือน server) — server ตรวจซ้ำ (PaymentAmountBelowTotalError)
// docs/fix/billing/confirm-payment-full-amount.md Rule A/G
const makeConfirmPaymentSchema = (invoiceAmount: number) => z.object({
    amount: z.coerce
        .number({error: 'กรุณากรอกจำนวนเงิน'})
        .positive('กรุณากรอกจำนวนเงินที่ถูกต้อง')
        .refine((amount) => Math.round(amount * 100) >= Math.round(invoiceAmount * 100),
            `ยอดที่กรอกน้อยกว่ายอดบิล ${formatCurrency(invoiceAmount)} บาท — ยืนยันได้เมื่อได้รับเงินครบเท่านั้น`),
    paymentDate: z.string().min(1, 'กรุณาเลือกวันที่ชำระ'),
    note: z.string().optional(),
});

type ConfirmPaymentSchema = ReturnType<typeof makeConfirmPaymentSchema>;
type ConfirmPaymentFormValues = z.infer<ConfirmPaymentSchema>;

interface ConfirmPaymentDialogProps {
    data: {roomId: string; roomNumber: string; invoiceId: string; invoiceAmount: number};
    onClose: () => void;
    onSuccess: () => void;
}

export function ConfirmPaymentDialog({data, onClose, onSuccess}: ConfirmPaymentDialogProps) {
    const [file, setFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    const confirmPaymentSchema = useMemo(() => makeConfirmPaymentSchema(data.invoiceAmount), [data.invoiceAmount]);
    const form = useForm<z.input<ConfirmPaymentSchema>, unknown, ConfirmPaymentFormValues>({
        resolver: zodResolver(confirmPaymentSchema),
        defaultValues: {
            amount: data.invoiceAmount,
            paymentDate: new Date().toISOString().split('T')[0],
            note: '',
        },
    });

    const {isLoading, onSubmit} = useFormAction<ConfirmPaymentFormValues>(
        async (formData) => {
            const uploadRes = await storageUploadAction({file: file!, bucket: SLIP_BUCKET, folder: SLIP_FOLDER});
            if (isResponseError(uploadRes)) return uploadRes;

            // บิล PAID + สลิป ใน transaction เดียวฝั่ง server
            return invoiceConfirmPaymentAction({
                invoiceId: data.invoiceId,
                amount: formData.amount,
                paymentDate: new Date(formData.paymentDate),
                note: formData.note || undefined,
                slipPath: (uploadRes as {path: string}).path,
            });
        },
        () => {onSuccess(); onClose();},
        'ยืนยันการชำระเงินสำเร็จ',
    );

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        const sizeError = validateFileSize(f, MAX_SLIP_SIZE_MB);
        if (sizeError) {
            toast.error(sizeError);
            return;
        }
        setFile(f);
        setPreviewUrl(URL.createObjectURL(f));
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (!f || !f.type.startsWith('image/')) return;
        const sizeError = validateFileSize(f, MAX_SLIP_SIZE_MB);
        if (sizeError) {
            toast.error(sizeError);
            return;
        }
        setFile(f);
        setPreviewUrl(URL.createObjectURL(f));
    };

    const handleRemoveFile = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setFile(null);
        setPreviewUrl(null);
    };

    const handleSubmit = form.handleSubmit(async (formData) => {
        if (!file) {
            toast.error('กรุณาแนบสลิปการโอนเงิน');
            return;
        }
        await onSubmit(formData);
    });

    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>ยืนยันการชำระเงิน — ห้อง {data.roomNumber}</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
                        {previewUrl ? (
                            <div className="relative overflow-hidden rounded-lg border border-border">
                                <img src={previewUrl} alt="slip preview" className="max-h-52 w-full object-contain"/>
                                <button type="button" onClick={handleRemoveFile}
                                        className="absolute right-2 top-2 rounded-full bg-background/80 p-1 hover:bg-background">
                                    <X className="h-4 w-4"/>
                                </button>
                            </div>
                        ) : (
                            <label
                                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-8 transition-colors hover:border-primary hover:bg-primary/5">
                                <Upload className="h-8 w-8 text-muted-foreground"/>
                                <p className="text-sm font-medium text-foreground">คลิกหรือลากไฟล์สลิปมาวาง</p>
                                <p className="text-xs text-muted-foreground">PNG, JPG ขนาดไม่เกิน 10MB</p>
                                <input type="file" accept="image/*" className="hidden" onChange={handleFileChange}/>
                            </label>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-foreground">จำนวนเงิน (บาท)</label>
                            <Input type="number" {...form.register('amount')} placeholder="0.00"/>
                            {form.formState.errors.amount && (
                                <p className="text-xs text-destructive">{form.formState.errors.amount.message}</p>
                            )}
                        </div>
                        <div className="space-y-1">
                            <label className="text-sm font-medium text-foreground">วันที่ชำระ</label>
                            <Input type="date" {...form.register('paymentDate')}/>
                            {form.formState.errors.paymentDate && (
                                <p className="text-xs text-destructive">{form.formState.errors.paymentDate.message}</p>
                            )}
                        </div>
                    </div>

                    <div className="space-y-1">
                        <label className="text-sm font-medium text-foreground">
                            หมายเหตุ <span className="text-xs text-muted-foreground">(ไม่บังคับ)</span>
                        </label>
                        <Input {...form.register('note')} placeholder="เช่น โอนผ่านพร้อมเพย์..."/>
                    </div>

                    <div className="flex justify-end gap-3">
                        <Button type="button" variant="outline" disabled={isLoading} onClick={onClose}>ยกเลิก</Button>
                        <Button type="submit" disabled={isLoading || !file}>
                            {isLoading
                                ? <><span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>กำลังยืนยัน...</>
                                : <><CreditCard className="mr-2 h-4 w-4"/>ยืนยันการชำระเงิน</>}
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
