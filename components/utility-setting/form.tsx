import type {z} from "zod";
import {Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Loader2} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Switch} from "@/components/ui/switch";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import * as React from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {
    RateEffectiveFrom,
    UtilityRateChangePreview,
    UtilitySettingCommand,
    UtilitySettingSchema,
    UtilitySettingUpdateSchema
} from "@/server/billing/applications/dto/utilitySetting.dto";
import {utilitySettingCreateAction} from "@/server/billing/infrastructure/actions/utilitySettingCreate.action";
import {utilitySettingUpdateAction} from "@/server/billing/infrastructure/actions/utilitySettingUpdate.action";
import {utilityRateChangePreviewAction} from "@/server/billing/infrastructure/actions/utilityRateChangePreview.action";
import {isResponseError} from "@/server/share/libs/isResponseErrorGuard";
import {handleActionResponse} from "@/server/share/libs/handleActionResponse";
import {RateEffectiveMonthDialog} from "@/components/utility-setting/RateEffectiveMonthDialog";
import {UNIT_PRICE_ROUND_DOWN_HINT} from "@/components/utility-setting/rateMonth";

type SaveCommand = UtilitySettingCommand & { effectiveFrom?: RateEffectiveFrom };

export interface UtilitySettingFormProps {
    onSuccess: () => void;
    defaultValues?: UtilitySettingCommand;
    mode: "add" | "edit";
}

const UtilitySettingForm = ({onSuccess, defaultValues, mode}: UtilitySettingFormProps) => {
    const schema = mode === "add" ? UtilitySettingSchema : UtilitySettingUpdateSchema;
    const form = useForm<z.input<typeof UtilitySettingSchema>, unknown, UtilitySettingCommand>({
        resolver: zodResolver(schema),
        defaultValues: {
            ...defaultValues,
        },
    });

    const {isLoading, onSubmit: save} = useFormAction<SaveCommand>(
        async (command): Promise<void | ResponseError> => {
            return mode === "add"
                ? await utilitySettingCreateAction(command)
                : await utilitySettingUpdateAction({...command, id: command.id ?? ''});
        },
        () => {
            form.reset();
            onSuccess();
        },
        t(MessageKeyMap.success.save)
    );

    // แก้อัตราของประเภทที่จดมิเตอร์แล้ว → ถามเดือนที่เริ่มใช้ก่อนบันทึก (docs/fix/billing/rate-change-flow.md Rule C)
    // เพิ่มอัตราแรกไม่ต้องถาม — ใช้ได้ตั้งแต่ต้น
    const [pending, setPending] = React.useState<{ command: UtilitySettingCommand; preview: UtilityRateChangePreview } | null>(null);
    const [isChecking, setIsChecking] = React.useState(false);

    const onSubmit = async (command: UtilitySettingCommand) => {
        if (mode === "add") return save(command);
        setIsChecking(true);
        try {
            const preview = await utilityRateChangePreviewAction({type: command.type, unitPrice: command.unitPrice});
            if (isResponseError(preview)) return handleActionResponse(preview);
            if (!preview) return save(command);
            setPending({command, preview});
        } finally {
            setIsChecking(false);
        }
    };

    const onChoose = async (effectiveFrom: RateEffectiveFrom) => {
        if (!pending) return;
        await save({...pending.command, effectiveFrom});
        setPending(null);
    };

    const busy = isLoading || isChecking;

    return (
        <>
        <RateEffectiveMonthDialog preview={pending?.preview ?? null} disabled={busy} onChoose={onChoose}
                                  onCancel={() => setPending(null)}/>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                {/* Type field */}
                <FormField
                    control={form.control}
                    name="type"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ประเภท</FormLabel>
                            <Select
                                onValueChange={field.onChange}
                                value={field.value}
                                disabled={busy || mode === "edit"}
                            >
                                <FormControl>
                                    <SelectTrigger>
                                        <SelectValue placeholder="โปรดเลือก"/>
                                    </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    <SelectItem value="ELECTRIC">ไฟฟ้า</SelectItem>
                                    <SelectItem value="WATER">น้ำประปา</SelectItem>
                                </SelectContent>
                            </Select>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                {/* UnitPrice field */}
                <FormField
                    control={form.control}
                    name="unitPrice"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ราคาต่อหน่วย (฿)</FormLabel>
                            <FormControl>
                                <Input
                                    type="number"
                                    placeholder="เช่น 8.50"
                                    step="0.0001"
                                    min="0"
                                    disabled={busy}
                                    {...field}
                                />
                            </FormControl>
                            <FormDescription>{UNIT_PRICE_ROUND_DOWN_HINT}</FormDescription>
                            <FormMessage/>
                        </FormItem>
                    )}
                />

                {/* IsActive field */}
                <FormField
                    control={form.control}
                    name="isActive"
                    render={({field}) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                                <FormLabel className="text-base">สถานะการทำงาน</FormLabel>
                                <FormDescription>เปิดหรือปิดการใช้งานอัตราค่าสาธารณูปโภคนี้</FormDescription>
                            </div>
                            <FormControl>
                                <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    disabled={busy}
                                />
                            </FormControl>
                        </FormItem>
                    )}
                />

                <Button type="submit" className="w-full mt-6" size="lg" disabled={busy}>
                    {busy ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin"/>
                            กำลังบันทึก...
                        </>
                    ) : (
                        "บันทึก"
                    )}
                </Button>
            </form>
        </Form>
        </>
    );
};

export default UtilitySettingForm;
