import type {z} from "zod";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Banknote, FileText, Loader2, Lock, Save} from "lucide-react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import * as React from "react";
import {useEffect, useRef} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {AdjustmentCommand, AdjustmentSchema} from "@/server/billing/applications/dto/adjustment.dto";
import {adjustmentCreateAction} from "@/server/billing/infrastructure/actions/adjustmentCreate.action";
import {adjustmentUpdateAction} from "@/server/billing/infrastructure/actions/adjustmentUpdate.action";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {MonthPicker} from "./MonthPicker";

export interface AdjustmentFormProps {
    onSuccess: () => void;
    defaultValues?: AdjustmentCommand;
    mode: "add" | "edit";
    rooms: RoomCommand[];
    // เดือนล่าสุดที่ถูก invoice ไปแล้วของแถวนี้ (null = ยังไม่มีเดือนไหนถูก invoice เลย แก้ได้อิสระ) — เฉพาะ mode "edit"
    // ดู docs/feature/billing/edit-invoice-adjustment.md ข้อ 5.1/5.4 (split-aware partial lock)
    lockedUntilMonth?: string | null;
}

const AdjustmentForm = ({onSuccess, defaultValues, mode, rooms, lockedUntilMonth}: AdjustmentFormProps) => {
    const isLocked = mode === 'edit' && !!lockedUntilMonth;
    const form = useForm<z.input<typeof AdjustmentSchema>, unknown, AdjustmentCommand>({
        resolver: zodResolver(AdjustmentSchema),
        defaultValues: {
            ...defaultValues,
        },
    });
    const {isLoading, onSubmit} = useFormAction<AdjustmentCommand>(
        async (command): Promise<void | ResponseError> => {
            return mode === 'add'
                ? await adjustmentCreateAction(command)
                : await adjustmentUpdateAction(command);
        },
        () => {
            form.reset();
            onSuccess();
            void warnIfDraftBill();
        },
        t(MessageKeyMap.success.save)
    );
    const handleError = (error: unknown) => {
        console.log('error:', error);
    };

    // default endMonth = startMonth + 1 เดือน — ข้าม effect แรกตอน mount เพื่อไม่ทับ endMonth เดิมที่โหลดมาตอน edit
    const startMonth = form.watch('startMonth');
    const isFirstRender = useRef(true);
    useEffect(() => {
        if (isFirstRender.current) {
            isFirstRender.current = false;
            return;
        }
        if (!startMonth) return;
        const [year, month] = startMonth.split('-').map(Number);
        if (!year || !month) return;
        const next = new Date(year, month);
        const nextEndMonth = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
        form.setValue('endMonth', nextEndMonth, {shouldValidate: true});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [startMonth]);

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, handleError)} className="space-y-4">
                {isLocked && (
                    <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"/>
                        <span>
                            มีการออกบิลถึงเดือน {lockedUntilMonth} แล้ว แก้ไขได้เฉพาะ &ldquo;เดือนสิ้นสุด&rdquo;
                            (ย่อลงมาได้ไม่ต่ำกว่า {lockedUntilMonth}) ถ้าต้องการเปลี่ยนจำนวนเงินตั้งแต่เดือนถัดไป
                            ให้บันทึกการย่อนี้ก่อน แล้วสร้างรายการใหม่ต่อจากเดือนที่ย่อ
                        </span>
                    </div>
                )}
                <FormField
                    control={form.control}
                    name="roomId"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ห้องพัก</FormLabel>
                            <Select
                                onValueChange={field.onChange}
                                defaultValue={field.value}
                                disabled={isLoading || isLocked || rooms.length === 0}
                            >
                                <FormControl>
                                    <SelectTrigger className="w-full">
                                        <SelectValue placeholder="เลือกห้องพัก"/>
                                    </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    {rooms.map((room) => (
                                        <SelectItem key={room.id} value={room.id as string}>
                                            ห้อง {room.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <FormMessage/>
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="name"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>รายการ</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <FileText
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        type="text"
                                        placeholder="เช่น ส่วนลดนักศึกษา, ค่าบริการเพิ่ม"
                                        className="pl-10"
                                        autoComplete="off"
                                        disabled={isLoading || isLocked}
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
                    name="type"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ประเภท</FormLabel>
                            <Select
                                onValueChange={field.onChange}
                                defaultValue={field.value}
                                disabled={isLoading || isLocked}
                            >
                                <FormControl>
                                    <SelectTrigger className="w-full">
                                        <SelectValue placeholder="เลือกประเภท"/>
                                    </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    <SelectItem value="DISCOUNT">ส่วนลด</SelectItem>
                                    <SelectItem value="SURCHARGE">ส่วนเพิ่ม</SelectItem>
                                </SelectContent>
                            </Select>
                            <FormMessage/>
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="amount"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>จำนวนเงิน</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <Banknote
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        type="number"
                                        placeholder="เช่น 500"
                                        className="pl-10"
                                        autoComplete="off"
                                        disabled={isLoading || isLocked}
                                        {...field}
                                    />
                                </div>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />
                <div className="grid grid-cols-2 gap-3">
                    <FormField
                        control={form.control}
                        name="startMonth"
                        render={({field}) => (
                            <FormItem>
                                <FormLabel>เดือนเริ่มต้น</FormLabel>
                                <FormControl>
                                    <MonthPicker
                                        value={field.value}
                                        onChange={field.onChange}
                                        disabled={isLoading || isLocked}
                                    />
                                </FormControl>
                                <FormMessage/>
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="endMonth"
                        render={({field}) => (
                            <FormItem>
                                <FormLabel>เดือนสิ้นสุด</FormLabel>
                                <FormControl>
                                    <MonthPicker
                                        value={field.value ?? ''}
                                        onChange={field.onChange}
                                        disabled={isLoading}
                                        min={isLocked ? lockedUntilMonth ?? undefined : undefined}
                                    />
                                </FormControl>
                                <FormMessage/>
                            </FormItem>
                        )}
                    />
                </div>
                <Button
                    type="submit"
                    className="w-full mt-6"
                    size="lg"
                    disabled={isLoading || rooms.length === 0}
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
export default AdjustmentForm;
