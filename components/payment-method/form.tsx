import type {z} from "zod";
import {Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Building2, Loader2, QrCode, Save, Upload, X} from "lucide-react";
import {QRCodeSVG} from "qrcode.react";
import generatePayload from "promptpay-qr";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import * as React from "react";
import {useState} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {PaymentMethodCommand, PaymentMethodSchema} from "@/server/billing/applications/dto/paymentMethod.dto";
import {PaymentMethodProps} from "@/server/billing/domain/entities/paymentMethod.entity";
import {paymentMethodCreateAction} from "@/server/billing/infrastructure/actions/paymentMethodCreate.action";
import {paymentMethodUpdateAction} from "@/server/billing/infrastructure/actions/paymentMethodUpdate.action";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {Switch} from "@/components/ui/switch";
import {isValidPromptPayId, stripPromptPaySeparators} from "@/server/share/libs/promptPay";
import {decodeQrFromFile} from "./decodeQrFromFile";

export interface PaymentMethodFormProps {
    onSuccess: () => void;
    defaultValues?: PaymentMethodCommand;
    mode: "add" | "edit";
}

function QrPreview({value}: { value: string | null }) {
    return (
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg border border-border bg-white p-1">
            {value ? <QRCodeSVG value={value} size={84} level="M"/> : <QrCode className="h-8 w-8 text-muted-foreground"/>}
        </div>
    );
}

const PaymentMethodForm = ({onSuccess, defaultValues, mode}: PaymentMethodFormProps) => {
    const [isDecoding, setIsDecoding] = useState(false);
    const [decodeError, setDecodeError] = useState<string | null>(null);

    const form = useForm<z.input<typeof PaymentMethodSchema>, unknown, PaymentMethodCommand>({
        resolver: zodResolver(PaymentMethodSchema),
        defaultValues: {
            type: "PROMPTPAY_QR",
            label: "",
            isActive: true,
            sortOrder: 0,
            ...defaultValues,
        },
    });

    // QR มาจาก promptPayId (พร้อมเพย์) หรือ qrPayload ที่ถอดจากรูป QR ของธนาคาร — ไม่อัปโหลดไฟล์รูปอีก
    // ดู docs/fix/billing/payment-method-qr-rules.md
    const {isLoading, onSubmit} = useFormAction<PaymentMethodCommand>(
        async (command): Promise<PaymentMethodProps | ResponseError> => mode === 'add'
            ? await paymentMethodCreateAction(command)
            : await paymentMethodUpdateAction(command),
        () => {
            form.reset();
            setDecodeError(null);
            onSuccess();
        },
        t(MessageKeyMap.success.save)
    );

    const handleError = (error: unknown) => {
        console.log('error:', error);
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        setIsDecoding(true);
        const payload = await decodeQrFromFile(f);
        setIsDecoding(false);
        if (!payload) {
            setDecodeError(MessageKeyMap.validate.qrNotFound);
            form.setValue('qrPayload', null);
            return;
        }
        setDecodeError(null);
        form.setValue('qrPayload', payload, {shouldValidate: true});
    };

    const handleRemoveQr = () => {
        setDecodeError(null);
        form.setValue('qrPayload', null);
    };

    const type = form.watch('type');
    const promptPayId = form.watch('promptPayId');
    const qrPayload = form.watch('qrPayload');
    const promptPayPreview = promptPayId && isValidPromptPayId(promptPayId)
        ? generatePayload(stripPromptPaySeparators(promptPayId), {})
        : null;
    const qrError = decodeError ?? form.formState.errors.qrPayload?.message ?? null;

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, handleError)} className="space-y-4">
                <FormField
                    control={form.control}
                    name="type"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ประเภทช่องทาง</FormLabel>
                            <Select
                                onValueChange={field.onChange}
                                defaultValue={field.value}
                                disabled={isLoading}
                            >
                                <FormControl>
                                    <SelectTrigger className="w-full">
                                        <SelectValue placeholder="เลือกประเภทช่องทาง"/>
                                    </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    <SelectItem value="PROMPTPAY_QR">พร้อมเพย์ (QR Code)</SelectItem>
                                    <SelectItem value="BANK_TRANSFER">โอนผ่านธนาคาร</SelectItem>
                                </SelectContent>
                            </Select>
                            <FormMessage/>
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="label"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ชื่อที่แสดงให้ผู้เช่าเห็น</FormLabel>
                            <FormControl>
                                <Input
                                    type="text"
                                    placeholder="เช่น พร้อมเพย์เจ้าของหอ, ธนาคารกสิกรไทย"
                                    disabled={isLoading}
                                    autoFocus
                                    {...field}
                                />
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                {type === 'PROMPTPAY_QR' && (
                    <FormField
                        control={form.control}
                        name="promptPayId"
                        render={({field}) => (
                            <FormItem>
                                <FormLabel>เลขพร้อมเพย์</FormLabel>
                                <div className="flex items-start gap-4">
                                    <div className="flex-1 space-y-2">
                                        <FormControl>
                                            <Input
                                                type="text"
                                                inputMode="numeric"
                                                placeholder="เช่น 08xxxxxxxx"
                                                disabled={isLoading}
                                                {...field}
                                                value={field.value ?? ""}
                                            />
                                        </FormControl>
                                        <FormDescription>
                                            เบอร์มือถือ 10 หลัก หรือเลขผู้เสียภาษี 13 หลัก — ใช้สร้าง QR
                                            ที่ฝังยอดเงินอัตโนมัติในใบแจ้งหนี้ ลองสแกน QR ตัวอย่างด้วยแอปธนาคารก่อนบันทึก
                                        </FormDescription>
                                        <FormMessage/>
                                    </div>
                                    <QrPreview value={promptPayPreview}/>
                                </div>
                            </FormItem>
                        )}
                    />
                )}

                {type === 'BANK_TRANSFER' && (
                    <>
                        <FormField
                            control={form.control}
                            name="bankName"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>ธนาคาร</FormLabel>
                                    <FormControl>
                                        <div className="relative">
                                            <Building2
                                                className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                            <Input
                                                type="text"
                                                placeholder="เช่น ธนาคารกสิกรไทย"
                                                className="pl-10"
                                                disabled={isLoading}
                                                {...field}
                                                value={field.value ?? ""}
                                            />
                                        </div>
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="accountName"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>ชื่อบัญชี</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="text"
                                            placeholder="ชื่อเจ้าของบัญชี"
                                            disabled={isLoading}
                                            {...field}
                                            value={field.value ?? ""}
                                        />
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />
                        <FormField
                            control={form.control}
                            name="accountNumber"
                            render={({field}) => (
                                <FormItem>
                                    <FormLabel>เลขบัญชี</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="text"
                                            placeholder="เลขที่บัญชีธนาคาร"
                                            disabled={isLoading}
                                            {...field}
                                            value={field.value ?? ""}
                                        />
                                    </FormControl>
                                    <FormMessage/>
                                </FormItem>
                            )}
                        />
                        <FormItem>
                            <FormLabel>QR รับเงินจากแอปธนาคาร</FormLabel>
                            <div className="flex flex-col items-center gap-4 sm:flex-row">
                                <QrPreview value={qrPayload ?? null}/>
                                <div className="flex flex-col items-center gap-1 sm:items-start">
                                    <div className="flex items-center gap-2">
                                        <label className="cursor-pointer">
                                            <span
                                                className="inline-flex items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm font-medium hover:bg-muted">
                                                {isDecoding ? <Loader2 className="h-4 w-4 animate-spin"/> :
                                                    <Upload className="h-4 w-4"/>}
                                                อัปโหลด QR
                                            </span>
                                            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                                                   disabled={isLoading || isDecoding}
                                                   onChange={handleFileChange}/>
                                        </label>
                                        {qrPayload && (
                                            <Button type="button" variant="ghost" size="sm"
                                                    onClick={handleRemoveQr}>
                                                <X className="mr-1 h-4 w-4"/>
                                                ยกเลิก
                                            </Button>
                                        )}
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        รูป QR รับเงินที่บันทึกจากแอปธนาคาร (PNG, JPG) — ระบบอ่าน QR แล้วสร้างใหม่ในใบแจ้งหนี้
                                    </p>
                                </div>
                            </div>
                            {qrError && (
                                <p className="text-sm font-medium text-destructive">{t(qrError)}</p>
                            )}
                        </FormItem>
                    </>
                )}

                <FormField
                    control={form.control}
                    name="isActive"
                    render={({field}) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                                <FormLabel className="text-base">เปิดใช้งาน</FormLabel>
                                <FormDescription>แสดงช่องทางนี้ให้ผู้เช่าเห็นตอนจ่ายเงิน</FormDescription>
                            </div>
                            <FormControl>
                                <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    disabled={isLoading}
                                />
                            </FormControl>
                        </FormItem>
                    )}
                />

                <Button
                    type="submit"
                    className="w-full mt-6"
                    size="lg"
                    disabled={isLoading}
                >
                    {isLoading ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                            กำลังบันทึก...
                        </>
                    ) : (
                        <>
                            <Save className="mr-2 h-4 w-4"/>
                            บันทึก
                        </>
                    )}
                </Button>
            </form>
        </Form>
    );
};
export default PaymentMethodForm;
