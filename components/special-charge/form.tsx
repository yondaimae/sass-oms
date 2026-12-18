import type {z} from "zod";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Banknote, CalendarDays, FileText, Loader2, Lock, Save} from "lucide-react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import * as React from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {SpecialChargeCommand, SpecialChargeSchema} from "@/server/billing/applications/dto/specialCharge.dto";
import {specialChargeCreateAction} from "@/server/billing/infrastructure/actions/specialChargeCreate.action";
import {specialChargeUpdateAction} from "@/server/billing/infrastructure/actions/specialChargeUpdate.action";
import {Switch} from "@/components/ui/switch";
import {RoomCommand} from "@/server/rooms/applications/dto/room.dto";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";

export interface SpecialChargeFormProps {
    onSuccess: () => void;
    defaultValues?: SpecialChargeCommand;
    mode: "add" | "edit";
    rooms: RoomCommand[];
    // true เมื่อแถวนี้ถูก invoice ไปแล้ว (binary lock ตาม occurredAt) — เฉพาะ mode "edit" ดู
    // docs/feature/billing/edit-invoice-special-charge.md ข้อ P1.1 (freeze ทั้ง record รวม isPaid ตามที่ตกลงกัน)
    isLocked?: boolean;
}

const SpecialChargeForm = ({onSuccess, defaultValues, mode, rooms, isLocked}: SpecialChargeFormProps) => {
    const locked = mode === 'edit' && !!isLocked;
    const form = useForm<z.input<typeof SpecialChargeSchema>, unknown, SpecialChargeCommand>({
        resolver: zodResolver(SpecialChargeSchema),
        defaultValues: {
            ...defaultValues,
        },
    });
    const {isLoading, onSubmit} = useFormAction<SpecialChargeCommand>(
        async (command): Promise<void | ResponseError> => {
            return mode === 'add'
                ? await specialChargeCreateAction(command)
                : await specialChargeUpdateAction(command);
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

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, handleError)} className="space-y-4">
                {locked && (
                    <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"/>
                        <span>
                            มีการออกบิลสำหรับรายการนี้แล้ว ไม่สามารถแก้ไขได้ (รวมสถานะการชำระ) กรุณาแก้ไขผ่านหน้าบิล
                            (แก้ไขบิล) แทน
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
                                disabled={isLoading || locked || rooms.length === 0}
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
                    name="description"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>รายการ</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <FileText
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        type="text"
                                        placeholder="เช่น ค่าปรับ, ค่าติดตั้ง"
                                        className="pl-10"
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
                                        disabled={isLoading || locked}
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
                    name="occurredAt"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>วันที่เกิดรายการ</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <CalendarDays
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        type="date"
                                        className="pl-10"
                                        disabled={isLoading || locked}
                                        value={field.value
                                            ? new Date(field.value as Date | string).toISOString().split('T')[0]
                                            : ''}
                                        onChange={(e) =>
                                            field.onChange(e.target.value ? new Date(e.target.value) : undefined)
                                        }
                                    />
                                </div>
                            </FormControl>
                            <FormMessage/>
                        </FormItem>
                    )}
                />
                <FormField
                    control={form.control}
                    name="isPaid"
                    render={({field}) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                                <FormLabel className="text-base">สถานะการชำระ</FormLabel>
                                <FormDescription>ระบุว่าค่าบริการนี้ชำระแล้วหรือยัง</FormDescription>
                            </div>
                            <FormControl>
                                <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    disabled={isLoading || locked}
                                />
                            </FormControl>
                        </FormItem>
                    )}
                />
                <Button
                    type="submit"
                    className="w-full mt-6"
                    size="lg"
                    disabled={isLoading || locked || rooms.length === 0}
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
export default SpecialChargeForm;
