'use client'

import {useState} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {z} from "zod";
import {Send, Upload, X} from "lucide-react";
import {toast} from "sonner";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {storageUploadAction} from "@/server/storage/infrastructure/actions/storageUpload.action";
import {tenantPlanPurchaseSlipAttachAction} from "@/server/tenant/infrastructure/actions/tenantPlanPurchaseSlipAttach.action";
import {useFormAction} from "@/hooks/useFormAction";
import {validateFileSize} from "@/server/share/libs/helper";
import {PLAN_PURCHASE_SLIP_FOLDER, PLATFORM_SLIP_BUCKET} from "@/server/share/constants/storageBuckets";
import {PLAN_PURCHASE_TEXT_MAX} from "@/server/tenant/applications/dto/tenantPlanPurchase.dto";

const MAX_SLIP_SIZE_MB = 10;

const slipFormSchema = z.object({
    note: z.string().optional(),
});

type SlipFormValues = z.infer<typeof slipFormSchema>;

interface OrderSlipFormProps {
    orderId: string;
    onSuccess: () => void;
}

// APP-18 — แนบสลิปเข้าใบสั่งซื้อ (ย้ายมาจาก PurchasePlanDialog เดิม) อัปโหลดเข้า bucket ของแพลตฟอร์มแล้วผูกกับใบ
export function OrderSlipForm({orderId, onSuccess}: OrderSlipFormProps) {
    const [file, setFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);

    const form = useForm<SlipFormValues>({
        resolver: zodResolver(slipFormSchema),
        defaultValues: {note: ''},
    });

    const {isLoading, onSubmit} = useFormAction<SlipFormValues>(
        async (formData) => {
            const uploadRes = await storageUploadAction({file: file!, bucket: PLATFORM_SLIP_BUCKET, folder: PLAN_PURCHASE_SLIP_FOLDER});
            if (isResponseError(uploadRes)) return uploadRes;

            return await tenantPlanPurchaseSlipAttachAction({
                purchaseId: orderId,
                slipPath: (uploadRes as { path: string }).path,
                note: formData.note || undefined,
            });
        },
        onSuccess,
        t(MessageKeyMap.content.orderSlipSubmitted),
    );

    const pickFile = (f: File | undefined) => {
        if (!f) return;
        const sizeError = validateFileSize(f, MAX_SLIP_SIZE_MB);
        if (sizeError) {
            toast.error(sizeError);
            return;
        }
        setFile(f);
        setPreviewUrl(URL.createObjectURL(f));
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        pickFile(f);
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (!f || !f.type.startsWith('image/')) return;
        pickFile(f);
    };

    const handleRemoveFile = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setFile(null);
        setPreviewUrl(null);
    };

    const handleSubmit = form.handleSubmit(async (formData) => {
        if (!file) {
            toast.error(t(MessageKeyMap.content.orderSlipRequired));
            return;
        }
        await onSubmit(formData);
    });

    return (
        <Card>
            <CardHeader>
                <CardTitle className="text-base">{t(MessageKeyMap.content.orderSlipTitle)}</CardTitle>
            </CardHeader>
            <CardContent>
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
                                <p className="text-sm font-medium text-foreground">{t(MessageKeyMap.content.orderSlipDrop)}</p>
                                <p className="text-xs text-muted-foreground">{t(MessageKeyMap.content.orderSlipTypes)}</p>
                                <input type="file" accept="image/*" className="hidden" onChange={handleFileChange}/>
                            </label>
                        )}
                    </div>

                    <div className="space-y-1">
                        <label className="text-sm font-medium text-foreground">{t(MessageKeyMap.content.orderSlipNote)}</label>
                        <Input {...form.register('note')} maxLength={PLAN_PURCHASE_TEXT_MAX} placeholder={t(MessageKeyMap.content.orderSlipNotePlaceholder)}/>
                    </div>

                    <Button type="submit" className="w-full" disabled={isLoading || !file}>
                        {isLoading
                            ? <span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"/>
                            : <Send className="mr-2 h-4 w-4"/>}
                        {t(MessageKeyMap.content.orderSlipSubmit)}
                    </Button>
                </form>
            </CardContent>
        </Card>
    );
}
