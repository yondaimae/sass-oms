import type {z} from "zod";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
import {Loader2, User} from "lucide-react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import * as React from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import {useFormAction} from "@/hooks/useFormAction";
import {ResponseError} from "@/server/share/dto/share.dto";
import {t} from "i18next";
import {MessageKeyMap} from "@/messages";
import {CommonExpenseCommand, CommonExpenseSchema} from "@/server/billing/applications/dto/commonExpense.dto";
import {commonExpenseCreateAction,} from "@/server/billing/infrastructure/actions/commonExpenseCreate.action";
import {Switch} from "@/components/ui/switch";
import {commonExpenseUpdateAction} from "@/server/billing/infrastructure/actions/commonExpenseUpdate.action";

export interface CommonExpenseFormProps {
    onSuccess: () => void,
    defaultValues?: CommonExpenseCommand,
    mode: "add" | "edit"
}

const CommonExpenseForm = ({onSuccess, defaultValues, mode}: CommonExpenseFormProps) => {
    const form = useForm<z.input<typeof CommonExpenseSchema>, unknown, CommonExpenseCommand>({
        resolver: zodResolver(CommonExpenseSchema),
        defaultValues: {
            name: "",
            amount: 0,
            isActive: true,
            ...defaultValues,
            // APP-04a — ระบบคิดแบบ "ต่อห้อง" เท่านั้น (แถวเก่าที่เป็น FIXED ก็บันทึกกลับเป็น PER_ROOM)
            method: "PER_ROOM",
        },
    })
    const {isLoading, onSubmit} = useFormAction<CommonExpenseCommand>(
        async (command): Promise<void | ResponseError> => {
            return mode === 'add' ? await commonExpenseCreateAction(command) : await commonExpenseUpdateAction(command)
        },
        () => {
            form.reset()
            onSuccess()
            void warnIfDraftBill()
        },
        t(MessageKeyMap.success.save)
    );
    const handleError = (error: unknown) => {
        console.log('error:', error)
    }
    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, handleError)} className="space-y-4">
                {/* Name field */}
                <FormField
                    control={form.control}
                    name="name"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>รายการ</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <User
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        type="text"
                                        placeholder="e.g., 101"
                                        className="pl-10"
                                        autoComplete="given-name"
                                        disabled={isLoading}
                                        aria-describedby="name-error"
                                        autoFocus
                                        {...field}
                                    />
                                </div>
                            </FormControl>
                            <FormMessage id="name-error"/>
                        </FormItem>
                    )}
                />
                {/* Amount field */}
                <FormField
                    control={form.control}
                    name="amount"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ราคา ({t(MessageKeyMap.content.commonExpenseAmountUnit)})</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <User
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        id="amount"
                                        type="number"
                                        placeholder="e.g., 5500"
                                        className="pl-10"
                                        autoComplete="given-name"
                                        disabled={isLoading}
                                        aria-describedby="amount-error"
                                        {...field}
                                    />
                                </div>
                            </FormControl>
                            <FormDescription>{t(MessageKeyMap.content.commonExpenseContractHint)}</FormDescription>
                            <FormMessage id="amount-error"/>
                        </FormItem>
                    )}
                />
                {/* IsActive field */}
                <FormField
                    control={form.control}
                    name="isActive" // ชื่อฟิลด์ใน Schema ของคุณ
                    render={({field}) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                            <div className="space-y-0.5">
                                <FormLabel className="text-base">สถานะการทำงาน</FormLabel>
                                <FormDescription>เปิดหรือปิดการทำงานของระบบในส่วนนี้</FormDescription>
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
                {/* Submit button */}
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
                        "บันทึก"
                    )}
                </Button>
            </form>
        </Form>
    )
}
export default CommonExpenseForm
