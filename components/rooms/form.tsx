import type {z} from "zod";
import {warnIfDraftBill} from "@/components/common/draftBillWarning";
import {Form, FormControl, FormField, FormItem, FormLabel, FormMessage} from "@/components/ui/form";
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
import {RoomCommand, roomSchema} from "@/server/rooms/applications/dto/room.dto";
import {roomCreateAction} from "@/server/rooms/infrastructure/actions/roomCreate.action";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select";
import {roomUpdateAction} from "@/server/rooms/infrastructure/actions/roomUpdate.action";

export interface RoomFormProps {
    onSuccess: () => void,
    defaultValues?: RoomCommand,
    mode: "add" | "edit"
}

const RoomForm = ({onSuccess, defaultValues, mode}: RoomFormProps) => {
    const form = useForm<z.input<typeof roomSchema>, unknown, RoomCommand>({
        resolver: zodResolver(roomSchema),
        defaultValues: {
            ...defaultValues,
        },
    })
    const {isLoading, onSubmit} = useFormAction<RoomCommand>(
        async (command): Promise<void | ResponseError> => {
            return mode === 'add' ? await roomCreateAction(command) : await roomUpdateAction(command)
        },
        () => {
            form.reset()
            onSuccess()
            if (mode === 'edit') void warnIfDraftBill()
        },
        t(MessageKeyMap.success.save)
    );
    const handleError = (error: unknown) => {
        console.log('error:', error)
    }
    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit, handleError)} className="space-y-4">
                {/* Room Number field */}
                <FormField
                    control={form.control}
                    name="name"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>หมายเลขห้อง</FormLabel>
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
                                        {...field}
                                    />
                                </div>
                            </FormControl>
                            <FormMessage id="name-error"/>
                        </FormItem>
                    )}
                />
                {/* LastName field */}
                <FormField
                    control={form.control}
                    name="baseRent"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>ค่าเช่าพื้นฐาน</FormLabel>
                            <FormControl>
                                <div className="relative">
                                    <User
                                        className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
                                    <Input
                                        id="baseRent"
                                        type="number"
                                        placeholder="e.g., 5500"
                                        className="pl-10"
                                        autoComplete="given-name"
                                        disabled={isLoading}
                                        aria-describedby="baseRent-error"
                                        {...field}
                                    />
                                </div>
                            </FormControl>
                            <FormMessage id="baseRent-error"/>
                        </FormItem>
                    )}
                />
                {/* Status field */}
                <FormField
                    control={form.control}
                    name="status"
                    render={({field}) => (
                        <FormItem>
                            <FormLabel>สถานะ</FormLabel>
                            <Select
                                onValueChange={field.onChange}
                                defaultValue={field.value}
                            >
                                <FormControl>
                                    <SelectTrigger>
                                        <SelectValue placeholder="เลือกสถานะ"/>
                                    </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    <SelectItem value="VACANT">ว่าง</SelectItem>
                                    <SelectItem value="OCCUPIED">มีผู้เข้าพักแล้ว</SelectItem>
                                </SelectContent>
                            </Select>
                            <FormMessage/>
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
export default RoomForm
