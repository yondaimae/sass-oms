'use client'

import {useEffect, useState} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {z} from "zod";
import {ImageIcon, RefreshCcw, Upload, X} from "lucide-react";
import {toast} from "sonner";
import {Dialog, DialogContent, DialogHeader, DialogTitle} from "@/components/ui/dialog";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {IResponseSlip} from "@/server/billing/applications/dto/slip.dto";
import {slipListAction} from "@/server/billing/infrastructure/actions/slipList.action";
import {slipUpdateAction} from "@/server/billing/infrastructure/actions/slipUpdate.action";
import {SLIP_BUCKET, SLIP_FOLDER} from "@/server/share/constants/storageBuckets";
import {storageUploadAction} from "@/server/storage/infrastructure/actions/storageUpload.action";
import {useFormAction} from "@/hooks/useFormAction";
import {formatCurrency} from "./billing.types";
import {validateFileSize} from "@/server/share/libs/helper";

const MAX_SLIP_SIZE_MB = 10;

const replaceSlipSchema = z.object({
    amount: z.coerce
        .number({error: 'กรุณากรอกจำนวนเงิน'})
        .positive('กรุณากรอกจำนวนเงินที่ถูกต้อง'),
    paymentDate: z.string().min(1, 'กรุณาเลือกวันที่ชำระ'),
    note: z.string().optional(),
});

type ReplaceSlipFormValues = z.infer<typeof replaceSlipSchema>;

interface ReplaceSlipDialogProps {
    data: { roomId: string; roomNumber: string; invoiceId: string };
    onClose: () => void;
    onSuccess: () => void;
}

export function ReplaceSlipDialog({data, onClose, onSuccess}: ReplaceSlipDialogProps) {
    const [existingSlip, setExistingSlip] = useState<IResponseSlip | null>(null);
    const [isFetching, setIsFetching] = useState(true);
    const [fetchFailed, setFetchFailed] = useState(false);
    const [file, setFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    const form = useForm<z.input<typeof replaceSlipSchema>, unknown, ReplaceSlipFormValues>({
        resolver: zodResolver(replaceSlipSchema),
        defaultValues: {
            amount: 0,
            paymentDate: new Date().toISOString().split('T')[0],
            note: '',
        },
    });

    useEffect(() => {
        async function fetchSlip() {
            const res = await slipListAction({
                filter: {invoiceId: data.invoiceId},
                skip: 0, take: 1,
            });
            if (isResponseError(res)) {
                setFetchFailed(true);
            } else if (res.data.length > 0) {
                const slip = res.data[0];
                setExistingSlip(slip);
                form.reset({
                    amount: slip.amount,
                    paymentDate: new Date(slip.paymentDate).toISOString().split('T')[0],
                    note: slip.note ?? '',
                });
            }
            setIsFetching(false);
        }

        fetchSlip();
    }, [data.invoiceId, form]);

    const {isLoading, onSubmit} = useFormAction<ReplaceSlipFormValues>(
        async (formData) => {
            const uploadRes = await storageUploadAction({file: file!, bucket: SLIP_BUCKET, folder: SLIP_FOLDER});
            if (isResponseError(uploadRes)) return uploadRes;

            return await slipUpdateAction({
                id: existingSlip!.id!,
                amount: formData.amount,
                paymentDate: new Date(formData.paymentDate),
                note: formData.note || undefined,
                slipPath: (uploadRes as { path: string }).path,
            });
        },
        () => {
            onSuccess();
            onClose();
        },
        'อัปเดตสลิปสำเร็จ',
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

    const handleRemoveFile = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setFile(null);
        setPreviewUrl(null);
    };

    const handleSubmit = form.handleSubmit(async (formData) => {
        if (!existingSlip?.id) return;
        if (!file) {
            toast.error('กรุณาแนบสลิปใหม่');
            return;
        }
        await onSubmit(formData);
    });

    return (
        <Dialog open onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>แทนที่สลิป — ห้อง {data.roomNumber}</DialogTitle>
                </DialogHeader>

                {isFetching ? (
                    <div className="flex h-32 items-center justify-center">
                        <span className="text-sm text-muted-foreground">กำลังโหลดข้อมูลสลิป...</span>
                    </div>
                ) : fetchFailed ? (
                    <div className="py-8 text-center">
                        <ImageIcon className="mx-auto mb-2 h-10 w-10 text-muted-foreground"/>
                        <p className="text-sm text-muted-foreground">โหลดข้อมูลสลิปไม่สำเร็จ กรุณาปิดแล้วลองใหม่อีกครั้ง</p>
                    </div>
                ) : !existingSlip ? (
                    // บิลชำระแบบไม่มีสลิป (รายห้อง/ทั้งรอบ) — ไม่มีสลิปให้แทนที่ จึงไม่ให้อัปโหลด (Rule H)
                    <div className="space-y-2 py-8 text-center">
                        <ImageIcon className="mx-auto mb-2 h-10 w-10 text-muted-foreground"/>
                        <p className="text-sm font-medium text-foreground">บิลนี้บันทึกว่าชำระแล้วโดยไม่มีสลิป</p>
                        <p className="text-xs text-muted-foreground">
                            จึงไม่มีสลิปให้แทนที่ — ยอดและสถานะบิลถูกต้องแล้ว ไม่ต้องทำอะไรเพิ่ม
                        </p>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div className="rounded-lg border border-border bg-muted/30 p-3">
                            <p className="mb-2 text-xs font-medium text-muted-foreground">สลิปปัจจุบัน</p>
                            <img src={existingSlip.slipUrl} alt="existing slip"
                                 className="max-h-36 w-full rounded object-contain"/>
                            <p className="mt-2 text-xs text-muted-foreground">
                                {formatCurrency(existingSlip.amount)} บาท
                                {' · '}{new Date(existingSlip.paymentDate).toLocaleDateString('th-TH')}
                            </p>
                        </div>

                        {previewUrl ? (
                            <div className="relative overflow-hidden rounded-lg border border-border">
                                <img src={previewUrl} alt="new slip" className="max-h-40 w-full object-contain"/>
                                <button type="button" onClick={handleRemoveFile}
                                        className="absolute right-2 top-2 rounded-full bg-background/80 p-1 hover:bg-background">
                                    <X className="h-4 w-4"/>
                                </button>
                                <p className="bg-primary/10 py-1 text-center text-xs text-primary">สลิปใหม่</p>
                            </div>
                        ) : (
                            <label
                                className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border p-6 transition-colors hover:border-primary hover:bg-primary/5">
                                <Upload className="h-6 w-6 text-muted-foreground"/>
                                <p className="text-sm font-medium text-foreground">แนบสลิปใหม่</p>
                                <p className="text-xs text-muted-foreground">PNG, JPG ขนาดไม่เกิน 10MB</p>
                                <input type="file" accept="image/*" className="hidden" onChange={handleFileChange}/>
                            </label>
                        )}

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
                            <Button type="button" variant="outline" disabled={isLoading}
                                    onClick={onClose}>ยกเลิก</Button>
                            <Button type="submit" disabled={isLoading || !file}>
                                {isLoading
                                    ? <><span
                                        className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>กำลังอัปเดต...</>
                                    : <><RefreshCcw className="mr-2 h-4 w-4"/>แทนที่สลิป</>}
                            </Button>
                        </div>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    );
}
