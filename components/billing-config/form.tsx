import type {z} from "zod";
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {CalendarClock, Loader2, Lock, Save} from "lucide-react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {RadioGroup, RadioGroupItem} from "@/components/ui/radio-group";
import * as React from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {
    BillingConfigCommand,
    BillingConfigSchema,
    BillingConfigUpdateSchema
} from "@/server/billing/applications/dto/billingConfig.dto";
import {billingConfigCreateAction} from "@/server/billing/infrastructure/actions/billingConfigCreate.action";
import {billingConfigUpdateAction} from "@/server/billing/infrastructure/actions/billingConfigUpdate.action";

export interface BillingConfigFormProps {
    onSuccess: () => void;
    defaultValues?: BillingConfigCommand;
    mode: "add" | "edit";
    // true เมื่อพื้นที่นี้เคยออกรอบบิลไปแล้ว — ล็อก cutoffDay ทั้งฟอร์ม (Safety Lock)
    isLocked?: boolean;
}

const BillingConfigForm = ({onSuccess, defaultValues, mode, isLocked}: BillingConfigFormProps) => {
    const locked = mode === 'edit' && !!isLocked;
    const form = useForm<z.input<typeof BillingConfigSchema>, unknown, BillingConfigCommand>({
        resolver: zodResolver(mode === 'edit' ? BillingConfigUpdateSchema : BillingConfigSchema),
        defaultValues: {
            cutoffDay: 25,
            invoiceOrientation: "PORTRAIT",
            ...defaultValues,
        },
    });
    const {isLoading, onSubmit} = useFormAction<BillingConfigCommand>(
        async (command): Promise<void | ResponseError> => {
            return mode === 'add'
                ? await billingConfigCreateAction(command)
                : await billingConfigUpdateAction(command);
        },
        () => {
            form.reset();
            onSuccess();
        },
        t(MessageKeyMap.success.save)
    );
    const handleError = (error: unknown) => {
        console.log('error:', error);
    };

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, handleError)} className="space-y-4">
                {locked && (
                    <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"/>
                        <span>มีการออกบิลไปแล้ว ไม่สามารถเปลี่ยนวันตัดรอบบิลได้ เพื่อป้องกันช่วงบิลที่ออกไปแล้วคลาดเคลื่อน</span>
                    </div>
                )}
                <FormField
                    control={form.control}
                    name="cutoffDay"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>วันตัดรอบบิล</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <CalendarClock
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        type="number"
                                        placeholder="เช่น 25"
                                        className="pl-10"
                                        min={25}
                                        max={31}
                                        autoComplete="off"
                                        disabled={isLoading || locked}
                                        autoFocus
                                        {...field}
                                    />
                                </div>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="invoiceOrientation"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>รูปแบบกระดาษรายงานบิล</FormLabel>
                            {/* ใบแจ้งหนี้ผู้เช่าเป็น A5 × 2 บน A4 แนวตั้งเสมอ — ค่านี้ใช้กับการพิมพ์รายงานเท่านั้น
                                (docs/feature/billing/tenant-print-invoice.md D3) */}
                            <p className="text-xs text-muted-foreground">ใช้กับการพิมพ์รายงานบิล — ใบแจ้งหนี้ผู้เช่าพิมพ์ A4 แนวตั้ง 2 ใบต่อแผ่นเสมอ</p>
                            <FormControl>
                                <RadioGroup
                                    onValueChange={field.onChange}
                                    value={field.value ?? 'PORTRAIT'}
                                    className="flex gap-4"
                                    disabled={isLoading}
                                >
                                    <FormItem className="flex items-center gap-2">
                                        <FormControl>
                                            <RadioGroupItem value="PORTRAIT"/>
                                        </FormControl>
                                        <FormLabel className="font-normal">แนวตั้ง (Portrait)</FormLabel>
                                    </FormItem>
                                    <FormItem className="flex items-center gap-2">
                                        <FormControl>
                                            <RadioGroupItem value="LANDSCAPE"/>
                                        </FormControl>
                                        <FormLabel className="font-normal">แนวนอน (Landscape)</FormLabel>
                                    </FormItem>
                                </RadioGroup>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />
                <Button
                    type="submit"
                    className="w-full mt-6"
                    size="lg"
                    disabled={isLoading || locked}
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
export default BillingConfigForm;
